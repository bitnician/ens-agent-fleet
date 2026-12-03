// Contract addresses per chain, read from deployments/<chain>.json. App and package code take every address from here.
import { type Address, getAddress, isAddress } from "viem";
import sepolia from "../../../deployments/sepolia.json" with { type: "json" };

export type EnsContracts = {
  ethRegistrar: Address;
  ethRegistry: Address;
  verifiableFactory: Address;
  userRegistryImpl: Address;
  permissionedResolverImpl: Address;
  universalResolver: Address;
  mockUsdc: Address;
};

export type Deployments = {
  chainId: number;
  ens: EnsContracts;
  erc8004: { identityRegistry: Address };
  project: Record<string, unknown>;
};

const FILES: Record<number, unknown> = { 11155111: sepolia };

function checkAddresses<T extends Record<string, unknown>>(section: T, path: string): { [K in keyof T]: Address } {
  const out: Record<string, Address> = {};
  for (const [key, value] of Object.entries(section)) {
    if (typeof value !== "string" || !isAddress(value, { strict: false })) {
      throw new Error(`deployments: ${path}.${key} is not an address`);
    }
    out[key] = getAddress(value);
  }
  return out as { [K in keyof T]: Address };
}

/** Validates a deployments object for `chainId` and returns it with checksummed addresses. */
export function parseDeployments(raw: unknown, chainId: number): Deployments {
  const d = raw as { chainId?: unknown; ens?: Record<string, unknown>; erc8004?: Record<string, unknown> };
  if (d.chainId !== chainId) throw new Error(`deployments: chainId ${String(d.chainId)} does not match ${chainId}`);
  if (!d.ens || !d.erc8004) throw new Error("deployments: missing ens or erc8004 section");
  const ens = checkAddresses(d.ens, "ens") as unknown as EnsContracts;
  const required: (keyof EnsContracts)[] = [
    "ethRegistrar",
    "ethRegistry",
    "verifiableFactory",
    "userRegistryImpl",
    "permissionedResolverImpl",
    "universalResolver",
    "mockUsdc",
  ];
  for (const key of required) if (!ens[key]) throw new Error(`deployments: ens.${key} is missing`);
  const erc8004 = checkAddresses(d.erc8004, "erc8004") as { identityRegistry: Address };
  const project = ((raw as { project?: Record<string, unknown> }).project ?? {}) as Record<string, unknown>;
  return { chainId, ens, erc8004, project };
}

/** The deployments for `chainId`; throws if the repo has no file for that chain. */
export function getDeployments(chainId: number): Deployments {
  const raw = FILES[chainId];
  if (!raw) throw new Error(`deployments: no deployments for chain ${chainId}`);
  return parseDeployments(raw, chainId);
}
