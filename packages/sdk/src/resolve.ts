// Client-side resolution of agents through the Universal Resolver, with the exact-name resolver rule.
import { type Address, type Hex, type PublicClient, zeroAddress } from "viem";
import { namehash, normalize } from "viem/ens";
import { universalResolverAbi } from "./abi.js";
import { getDeployments } from "./deployments.js";
import { dnsEncode } from "./dns.js";
import { decodeEvmAddress } from "./erc7930.js";
import { TEXT_KEYS } from "./roles.js";
import { retryWhileBlockMissing } from "./rpc.js";

/** A name that fails a verifier rule. `reason` is shown to users as is. */
export class AgentRejected extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "AgentRejected";
  }
}

/**
 * The resolver set on `name` itself, at `blockNumber`. Throws AgentRejected if the name has none, or only inherits an
 * ancestor's: roles are per record key, so a parent agent's endpoint key can write `agent-endpoint[mcp]` for any
 * name under it on the parent's resolver. Only a name with its own registry entry and resolver is an agent.
 */
export async function ownResolver(client: PublicClient, name: string, blockNumber: bigint): Promise<Address> {
  const { universalResolver } = getDeployments(await client.getChainId()).ens;
  const [resolver, , offset] = await retryWhileBlockMissing(() =>
    client.readContract({
      address: universalResolver,
      abi: universalResolverAbi,
      functionName: "findResolver",
      args: [dnsEncode(name)],
      blockNumber,
    }),
  );
  if (resolver === zeroAddress) throw new AgentRejected(`${name} has no resolver`);
  if (offset !== 0n) throw new AgentRejected(`${name} has no resolver of its own (it inherits a parent's)`);
  return resolver;
}

export type ResolvedAgent = {
  /** Normalized name. */
  ensName: string;
  node: Hex;
  resolver: Address;
  /** `agent-endpoint[mcp]`, or null if unset. */
  endpoint: string | null;
  /** Decoded ERC-7930 `agent-signer`: the identity key that must sign endpoint challenges. */
  signer: { chainId: number; address: Address };
  context: string | null;
  /** Extra text records asked for in `keys` (empty string when unset). */
  records: Record<string, string>;
  /** Every value above was read at this block. */
  blockNumber: bigint;
};

/**
 * Reads an agent's records through the Universal Resolver (viem's chain default, no overrides), all at one fresh
 * block. Throws AgentRejected unless the name has its own resolver and a valid `agent-signer`.
 */
export async function resolveAgent(
  client: PublicClient,
  name: string,
  { keys = [], blockNumber }: { keys?: string[]; blockNumber?: bigint } = {},
): Promise<ResolvedAgent> {
  const ensName = normalize(name);
  // cacheTime 0: viem caches the block number for a few seconds, which could hide a fresh revocation.
  const block = blockNumber ?? (await client.getBlockNumber({ cacheTime: 0 }));
  const read = (key: string) =>
    retryWhileBlockMissing(() => client.getEnsText({ name: ensName, key, blockNumber: block })).then((v) => v ?? "");
  const [resolver, endpoint, signerRaw, context, ...extra] = await Promise.all([
    ownResolver(client, ensName, block),
    read(TEXT_KEYS.ENDPOINT_MCP),
    read(TEXT_KEYS.SIGNER),
    read(TEXT_KEYS.CONTEXT),
    ...keys.map(read),
  ]);
  if (!signerRaw) throw new AgentRejected(`${ensName} has no agent-signer`);
  let signer: ResolvedAgent["signer"];
  try {
    signer = decodeEvmAddress(signerRaw);
  } catch (e) {
    throw new AgentRejected(`${ensName} has a malformed agent-signer (${(e as Error).message})`);
  }
  return {
    ensName,
    node: namehash(ensName),
    resolver,
    endpoint: endpoint || null,
    signer,
    context: context || null,
    records: Object.fromEntries(keys.map((k, i) => [k, extra[i] as string])),
    blockNumber: block,
  };
}

export type ListedAgent = { name: string } & ({ agent: ResolvedAgent } | { rejected: string });

/**
 * Lists the agents named in the company's `agent-directory`, each resolved with resolveAgent at one shared block. An
 * entry that fails a verifier rule stays in the list with its reason, so a dashboard can show it as untrusted.
 */
export async function listAgents(
  client: PublicClient,
  companyName: string,
  { keys }: { keys?: string[] } = {},
): Promise<{ company: string; blockNumber: bigint; agents: ListedAgent[] }> {
  const company = normalize(companyName);
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  await ownResolver(client, company, blockNumber);
  const raw = await retryWhileBlockMissing(() =>
    client.getEnsText({ name: company, key: TEXT_KEYS.DIRECTORY, blockNumber }),
  );
  const labels = [
    ...new Set(
      (raw ?? "")
        .split(",")
        .map((l) => l.trim())
        .filter(Boolean),
    ),
  ];
  const agents = await Promise.all(
    labels.map(async (label): Promise<ListedAgent> => {
      let name = `${label}.${company}`;
      try {
        name = normalize(name);
      } catch {
        return { name, rejected: "not a valid ENS name" };
      }
      try {
        return { name, agent: await resolveAgent(client, name, { keys, blockNumber }) };
      } catch (e) {
        if (e instanceof AgentRejected) return { name, rejected: e.reason };
        throw e;
      }
    }),
  );
  return { company, blockNumber, agents };
}
