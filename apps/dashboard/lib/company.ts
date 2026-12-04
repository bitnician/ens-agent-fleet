// The company section of deployments/<chain>.json, validated once. Addresses are data; authority is read on chain.
import { type Address, getAddress, isAddress } from "viem";
import { deployments } from "@/lib/chain";

type CompanyData = {
  name?: unknown;
  label?: unknown;
  registry?: unknown;
  resolver?: unknown;
  owner?: unknown;
};

const raw = deployments.project.company as CompanyData | undefined;

function readAddress(field: keyof CompanyData): Address | undefined {
  const value = raw?.[field];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !isAddress(value, { strict: false })) {
    throw new Error(`deployments: project.company.${field} is not an address`);
  }
  return getAddress(value);
}

const registry = readAddress("registry");
if (!registry) throw new Error("deployments: project.company.registry is missing");

export const company = {
  name: typeof raw?.name === "string" ? raw.name : "",
  label: typeof raw?.label === "string" ? raw.label : "",
  registry,
  resolver: readAddress("resolver"),
  /** Display label from the deployments file. Never compare it to an account to authorize a write. */
  owner: readAddress("owner"),
} as const;
