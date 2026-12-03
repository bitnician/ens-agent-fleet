// Nested agents: a child UserRegistry under an existing (reserved) agent entry, e.g. for `child.agent-a.<company>`.
import { type Address, type Hash, labelhash } from "viem";
import { userRegistryAbi } from "../abi.js";
import type { Deployments } from "../deployments.js";
import { deployCompanyRegistry } from "./company.js";
import { type AdminClients, send } from "./send.js";

/**
 * Deploys a child UserRegistry (company as root), sets its canonical parent to `parentRegistry`/`label`, then points
 * the parent entry at it. Agents created in the child must get their own resolver (createAgent always does): a name
 * without one inherits the parent's resolver, where the parent agent's endpoint key could write it.
 */
export async function attachSubregistry(
  clients: AdminClients,
  opts: { deployments: Deployments; parentRegistry: Address; label: string },
): Promise<{ registry: Address; hashes: Record<"deploy" | "setParent" | "setSubregistry", Hash> }> {
  const { registry, hash: deploy } = await deployCompanyRegistry(clients, { deployments: opts.deployments });
  const setParent = await send(clients, {
    address: registry,
    abi: userRegistryAbi,
    functionName: "setParent",
    args: [opts.parentRegistry, opts.label],
  });
  const setSubregistry = await send(clients, {
    address: opts.parentRegistry,
    abi: userRegistryAbi,
    functionName: "setSubregistry",
    args: [BigInt(labelhash(opts.label)), registry],
  });
  return { registry, hashes: { deploy, setParent: setParent.hash, setSubregistry: setSubregistry.hash } };
}
