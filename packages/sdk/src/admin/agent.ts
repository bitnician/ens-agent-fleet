// Agent lifecycle: each agent is a reserved entry in the company registry with its own PermissionedResolver.
import { type Address, encodeFunctionData, type Hash, labelhash, maxUint64, zeroAddress } from "viem";
import { normalize } from "viem/ens";
import { permissionedResolverAbi, userRegistryAbi, verifiableFactoryAbi } from "../abi.js";
import type { Deployments } from "../deployments.js";
import { dnsEncode } from "../dns.js";
import { encodeEvmAddress } from "../erc7930.js";
import { COMPANY_RESOLVER_ROOT, RESOLVER_ROLES, TEXT_KEYS, textKeyResource } from "../roles.js";
import { companyAccount, randomSalt } from "./company.js";
import { type AdminClients, pinnedRead, send } from "./send.js";

export type CreateAgentOptions = {
  deployments: Deployments;
  /** The company's UserRegistry, parent of the agent's name. */
  registry: Address;
  /** Name of the registry's owner: `company.eth`, or the parent agent for a nested one (`agent-a.company.eth`). */
  companyName: string;
  /** A single normalized label, e.g. `agent-a`. */
  label: string;
  /** Short description stored as `agent-context`. */
  context: string;
  /** Identity key that signs endpoint challenges, stored as an ERC-7930 `agent-signer`. */
  identity: Address;
  /** The only key allowed to write the agent's `agent-endpoint[mcp]`. */
  endpointKey: Address;
  salt?: bigint;
};

/**
 * Creates an agent: a fresh PermissionedResolver (company holds every root role; agent-context and agent-signer
 * seeded at initialize), a reserved registry entry pointing at it, and a single-key grant for the endpoint key.
 */
export async function createAgent(
  clients: AdminClients,
  opts: CreateAgentOptions,
): Promise<{ name: string; resolver: Address; hashes: Record<"deployResolver" | "register" | "grant", Hash> }> {
  const { deployments, registry, label, salt = randomSalt() } = opts;
  if (label.includes(".") || normalize(label) !== label)
    throw new Error(`createAgent: "${label}" is not a normalized label`);
  const name = `${label}.${normalize(opts.companyName)}`;
  const dnsName = dnsEncode(name);
  const chainId = await clients.publicClient.getChainId();

  const setText = (key: string, value: string) =>
    encodeFunctionData({ abi: permissionedResolverAbi, functionName: "setText", args: [dnsName, key, value] });
  const init = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "initialize",
    args: [
      [{ account: companyAccount(clients), roleBitmap: COMPANY_RESOLVER_ROOT }],
      [setText(TEXT_KEYS.CONTEXT, opts.context), setText(TEXT_KEYS.SIGNER, encodeEvmAddress(chainId, opts.identity))],
    ],
  });
  // Simulate the registry entry first, against the resolver's predicted address: a label that cannot be registered
  // (still active, or not allowed) fails here, before a resolver is deployed for nothing.
  const company = companyAccount(clients);
  const predicted = await clients.publicClient.readContract({
    address: deployments.ens.verifiableFactory,
    abi: verifiableFactoryAbi,
    functionName: "predictProxyAddress",
    args: [company, salt],
  });
  const registerCall = {
    address: registry,
    abi: userRegistryAbi,
    functionName: "register",
    args: [label, zeroAddress, zeroAddress, predicted, 0n, maxUint64],
  } as const;
  try {
    await pinnedRead(clients.publicClient, (blockNumber) =>
      clients.publicClient.simulateContract({ ...registerCall, account: company, blockNumber }),
    );
  } catch (cause) {
    throw new Error(`createAgent: ${label} cannot be registered in ${registry}`, { cause });
  }

  const deployed = await send(clients, {
    address: deployments.ens.verifiableFactory,
    abi: verifiableFactoryAbi,
    functionName: "deployProxy",
    args: [deployments.ens.permissionedResolverImpl, salt, init],
  });
  const resolver = deployed.result;
  if (resolver !== predicted) throw new Error(`createAgent: resolver ${resolver} is not the predicted ${predicted}`);

  // Reserved entry: no owner, no token, never expires. Only the company's root roles can change it.
  const register = await send(clients, {
    ...registerCall,
    args: [label, zeroAddress, zeroAddress, resolver, 0n, maxUint64],
  });

  const endpointSetter = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: ["0x", TEXT_KEYS.ENDPOINT_MCP, ""],
  });
  const grant = await send(clients, {
    address: resolver,
    abi: permissionedResolverAbi,
    functionName: "grantSetterRoles",
    args: [endpointSetter, opts.endpointKey],
  });

  return { name, resolver, hashes: { deployResolver: deployed.hash, register: register.hash, grant: grant.hash } };
}

/**
 * Retires an agent in two txs. First a resolver multicall: revokes the endpoint key's SET_TEXT on
 * agent-endpoint[mcp], then clears the endpoint and agent-signer so clients stop connecting and stop trusting the
 * identity key (agent-context stays). It then reads the key's roles on the endpoint resource and at root, and throws
 * if any remain (a grant this module did not make). Last, it unregisters the name from `registry`: the name stops
 * resolving and the label can be reused.
 */
export async function retireAgent(
  clients: AdminClients,
  opts: {
    name: string;
    /** Registry holding the agent's reserved entry: the company registry, or a child registry for nested agents. */
    registry: Address;
    resolver: Address;
    endpointKey: Address;
  },
): Promise<{ hashes: Record<"retire" | "unregister", Hash> }> {
  const dnsName = dnsEncode(opts.name);
  const clear = (key: string) =>
    encodeFunctionData({ abi: permissionedResolverAbi, functionName: "setText", args: [dnsName, key, ""] });
  const endpointResource = textKeyResource(TEXT_KEYS.ENDPOINT_MCP);
  const calls = [
    encodeFunctionData({
      abi: permissionedResolverAbi,
      functionName: "revokeRoles",
      args: [endpointResource, RESOLVER_ROLES.SET_TEXT, opts.endpointKey],
    }),
    clear(TEXT_KEYS.ENDPOINT_MCP),
    clear(TEXT_KEYS.SIGNER),
  ];
  const { hash } = await send(clients, {
    address: opts.resolver,
    abi: permissionedResolverAbi,
    functionName: "multicall",
    args: [calls],
  });

  for (const resource of [endpointResource, 0n]) {
    const left = await pinnedRead(clients.publicClient, (blockNumber) =>
      clients.publicClient.readContract({
        address: opts.resolver,
        abi: permissionedResolverAbi,
        functionName: "roles",
        args: [resource, opts.endpointKey],
        blockNumber,
      }),
    );
    if (left !== 0n) {
      throw new Error(
        `retireAgent: ${opts.endpointKey} still holds roles 0x${left.toString(16)} on resource ${resource}`,
      );
    }
  }
  const label = opts.name.split(".")[0] as string;
  const unregister = await send(clients, {
    address: opts.registry,
    abi: userRegistryAbi,
    functionName: "unregister",
    args: [BigInt(labelhash(label))],
  });
  return { hashes: { retire: hash, unregister: unregister.hash } };
}
