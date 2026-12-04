// Read-only namespace lookups: which registry holds a name, its resolver and subregistry, and the one-resolver invariant.
import { userRegistryAbi } from "@fleet/sdk";
import { assertDistinctResolvers } from "@fleet/sdk/admin";
import { type Address, type PublicClient, zeroAddress } from "viem";
import { normalize } from "viem/ens";
import { deployments } from "@/lib/chain";
import { company } from "@/lib/company";

export type RegistryEntry = {
  /** Full ENS name this entry describes. */
  name: string;
  /** The label inside `registry` (the last segment for a nested name). */
  label: string;
  registry: Address;
  resolver: Address;
  subregistry: Address;
};

export type NameTarget = { kind: "company" | "agent"; label: string; name: string };

export type InvariantResult = { ok: true; resolvers: Map<string, Address> } | { ok: false; reason: string };

/** A label is one or more normalized dot-separated segments, e.g. `agent-a` or `child.agent-a`. */
export function splitLabel(label: string): string[] {
  const parts = label.split(".");
  for (const part of parts) {
    let normalized: string;
    try {
      normalized = normalize(part);
    } catch {
      throw new Error(`"${label}" is not a normalized label`);
    }
    if (!part || part.includes(",") || normalized !== part) {
      throw new Error(`"${label}" is not a normalized label`);
    }
  }
  return parts;
}

/** The label of a name under the company, e.g. `child.agent-a.agentfleet.eth` -> `child.agent-a`. */
export function labelFromName(name: string): string {
  const suffix = `.${company.name}`;
  if (!name.endsWith(suffix)) throw new Error(`${name} is not under ${company.name}`);
  return name.slice(0, -suffix.length);
}

export const lastLabel = (label: string): string => label.slice(label.lastIndexOf(".") + 1);

/** Accepts a label (`agent-a`, `child.agent-a`), a full name under the company, or the company itself. */
export function toTarget(input: string): NameTarget {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a name or label.");
  let normalized: string;
  try {
    normalized = normalize(trimmed);
  } catch {
    throw new Error(`"${input}" is not a valid ENS name`);
  }
  if (normalized === company.name || normalized === company.label) {
    return { kind: "company", label: company.label, name: company.name };
  }
  const suffix = `.${company.name}`;
  if (normalized.endsWith(suffix)) {
    const label = normalized.slice(0, -suffix.length);
    splitLabel(label);
    return { kind: "agent", label, name: normalized };
  }
  if (normalized.endsWith(".eth")) throw new Error(`"${input}" is outside ${company.name}`);
  splitLabel(normalized);
  return { kind: "agent", label: normalized, name: `${normalized}.${company.name}` };
}

/** The registry holding `label`'s entry: the company registry, or a parent's subregistry for a nested name. */
export async function registryForLabel(
  publicClient: PublicClient,
  companyRegistry: Address,
  label: string,
): Promise<Address> {
  const parts = splitLabel(label);
  let registry = companyRegistry;
  for (const part of parts.slice(0, -1)) {
    const next = await publicClient.readContract({
      address: registry,
      abi: userRegistryAbi,
      functionName: "getSubregistry",
      args: [part],
    });
    if (next === zeroAddress) throw new Error(`${part} has no subregistry`);
    registry = next;
  }
  return registry;
}

/** The resolver and subregistry of `label` in `registry`, read at one call each. */
export async function readRegistryEntry(
  publicClient: PublicClient,
  registry: Address,
  label: string,
  name = label,
): Promise<RegistryEntry> {
  const [resolver, subregistry] = await Promise.all([
    publicClient.readContract({
      address: registry,
      abi: userRegistryAbi,
      functionName: "getResolver",
      args: [label],
    }),
    publicClient.readContract({
      address: registry,
      abi: userRegistryAbi,
      functionName: "getSubregistry",
      args: [label],
    }),
  ]);
  return { name, label, registry, resolver, subregistry };
}

/** The registry entry for a company or agent target. The company's own entry lives in the ETHRegistry. */
export async function readTarget(publicClient: PublicClient, target: NameTarget): Promise<RegistryEntry> {
  if (target.kind === "company") {
    return readRegistryEntry(publicClient, deployments.ens.ethRegistry, target.label, target.name);
  }
  const registry = await registryForLabel(publicClient, company.registry, target.label);
  return readRegistryEntry(publicClient, registry, lastLabel(target.label), target.name);
}

/**
 * The one-resolver-per-name invariant, as a result instead of a throw. `check` is injectable so tests can avoid a
 * fork; the default is the SDK's canonical check.
 */
export async function checkDistinctResolvers(
  publicClient: PublicClient,
  entries: { name: string; registry: Address }[],
  check: typeof assertDistinctResolvers = assertDistinctResolvers,
): Promise<InvariantResult> {
  if (entries.length === 0) return { ok: true, resolvers: new Map() };
  try {
    return { ok: true, resolvers: await check(publicClient, entries) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
