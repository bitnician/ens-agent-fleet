// The company name's own resolver, holding `agent-directory`: the list clients read to find the company's agents.
import { type Address, encodeFunctionData, type Hash, labelhash } from "viem";
import { normalize } from "viem/ens";
import { ethRegistryAbi, permissionedResolverAbi, verifiableFactoryAbi } from "../abi.js";
import type { Deployments } from "../deployments.js";
import { dnsEncode } from "../dns.js";
import { COMPANY_RESOLVER_ROOT, TEXT_KEYS } from "../roles.js";
import { companyAccount, randomSalt } from "./company.js";
import { type AdminClients, send } from "./send.js";

/** `agent-directory` value: agent labels relative to the company name (`agent-a`, `child.agent-a`), comma-separated. */
export function encodeDirectory(labels: string[]): string {
  for (const label of labels) {
    if (!label || label.includes(",") || normalize(label) !== label)
      throw new Error(`agent-directory: "${label}" is not a normalized label`);
  }
  if (new Set(labels).size !== labels.length) throw new Error("agent-directory: duplicate label");
  return labels.join(",");
}

/**
 * Gives `<label>.eth` its own PermissionedResolver (company holds every root role, nobody else any), seeded with
 * `agent-directory`, and points the ETHRegistry entry at it. Never reuse an agent's resolver here: one resolver per name.
 */
export async function deployCompanyResolver(
  clients: AdminClients,
  opts: { deployments: Deployments; label: string; agents: string[]; salt?: bigint },
): Promise<{ resolver: Address; hashes: Record<"deployResolver" | "setResolver", Hash> }> {
  const { deployments, label, salt = randomSalt() } = opts;
  const init = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "initialize",
    args: [
      [{ account: companyAccount(clients), roleBitmap: COMPANY_RESOLVER_ROOT }],
      [directoryCall(`${label}.eth`, opts.agents)],
    ],
  });
  const deployed = await send(clients, {
    address: deployments.ens.verifiableFactory,
    abi: verifiableFactoryAbi,
    functionName: "deployProxy",
    args: [deployments.ens.permissionedResolverImpl, salt, init],
  });
  const setResolver = await send(clients, {
    address: deployments.ens.ethRegistry,
    abi: ethRegistryAbi,
    functionName: "setResolver",
    args: [BigInt(labelhash(label)), deployed.result],
  });
  return { resolver: deployed.result, hashes: { deployResolver: deployed.hash, setResolver: setResolver.hash } };
}

/** Replaces `agent-directory` on the company name's resolver. */
export async function setAgentDirectory(
  clients: AdminClients,
  opts: { resolver: Address; companyName: string; agents: string[] },
): Promise<{ hash: Hash }> {
  const { hash } = await send(clients, {
    address: opts.resolver,
    abi: permissionedResolverAbi,
    functionName: "multicall",
    args: [[directoryCall(opts.companyName, opts.agents)]],
  });
  return { hash };
}

const directoryCall = (companyName: string, agents: string[]) =>
  encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: [dnsEncode(companyName), TEXT_KEYS.DIRECTORY, encodeDirectory(agents)],
  });
