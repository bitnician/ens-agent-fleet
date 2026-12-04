// Authority is read on chain: the company root role on a registry. Never compare against a stored address.
import { COMPANY_REGISTRY_ROOT, userRegistryAbi } from "@fleet/sdk";
import type { Address, PublicClient } from "viem";
import { company } from "@/lib/company";

/** True when `account` holds every company registry role (and their admins) on `registry`. */
export function isRegistryRoot(publicClient: PublicClient, registry: Address, account: Address): Promise<boolean> {
  return publicClient.readContract({
    address: registry,
    abi: userRegistryAbi,
    functionName: "hasRoles",
    args: [0n, COMPANY_REGISTRY_ROOT, account],
  });
}

/** The company owner is root on the company registry. `company.owner` is only a display label. */
export function isCompanyOwner(publicClient: PublicClient, account: Address): Promise<boolean> {
  return isRegistryRoot(publicClient, company.registry, account);
}

export type OwnerState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "owner" }
  | { status: "view-only" }
  | { status: "error"; message: string };
