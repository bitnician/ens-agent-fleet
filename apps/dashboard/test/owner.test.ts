import { COMPANY_REGISTRY_ROOT } from "@fleet/sdk";
import type { Address, PublicClient } from "viem";
import { describe, expect, it, vi } from "vitest";
import { company } from "@/lib/company";
import { isCompanyOwner, isRegistryRoot } from "@/lib/owner";

const ALICE = "0x1111111111111111111111111111111111111111" as const;

function client(returnValue: boolean) {
  const readContract = vi.fn().mockResolvedValue(returnValue);
  return { readContract, publicClient: { readContract } as unknown as PublicClient };
}

describe("isRegistryRoot", () => {
  it("checks hasRoles(0, COMPANY_REGISTRY_ROOT, account) on the registry", async () => {
    const { readContract, publicClient } = client(true);
    const registry = "0x2222222222222222222222222222222222222222" as Address;
    const ok = await isRegistryRoot(publicClient, registry, ALICE);
    expect(ok).toBe(true);
    expect(readContract).toHaveBeenCalledTimes(1);
    expect(readContract.mock.calls[0][0]).toMatchObject({
      address: registry,
      functionName: "hasRoles",
      args: [0n, COMPANY_REGISTRY_ROOT, ALICE],
    });
  });

  it("returns false when the chain says the account lacks the root role", async () => {
    const { publicClient } = client(false);
    expect(await isRegistryRoot(publicClient, ALICE, ALICE)).toBe(false);
  });
});

describe("isCompanyOwner", () => {
  it("asks the company registry on chain and never compares to a stored address", async () => {
    const { readContract, publicClient } = client(true);
    // ALICE is not company.owner; authority comes from the on-chain answer, not a string match.
    expect(ALICE.toLowerCase()).not.toBe((company.owner ?? "").toLowerCase());
    expect(await isCompanyOwner(publicClient, ALICE)).toBe(true);
    expect(readContract.mock.calls[0][0].address).toBe(company.registry);
    expect(readContract.mock.calls[0][0].functionName).toBe("hasRoles");
    expect(readContract.mock.calls[0][0].args).toEqual([0n, COMPANY_REGISTRY_ROOT, ALICE]);
  });

  it("is false for a connected non-owner account", async () => {
    const { publicClient } = client(false);
    expect(await isCompanyOwner(publicClient, ALICE)).toBe(false);
  });
});
