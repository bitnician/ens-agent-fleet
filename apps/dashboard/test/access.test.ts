import { COMPANY_REGISTRY_ROOT, COMPANY_RESOLVER_ROOT } from "@fleet/sdk";
import { describe, expect, it } from "vitest";
import { type AccessAccount, accessSummary, accountLabels, canWriteKey, roots, upgraders, writers } from "@/lib/access";
import { ROLE_OFFSETS } from "@/lib/roles";

const OWNER = "0x9b36cb589d54369dcADFF53c868f1cbD7c8C57E7" as const;
const ENDPOINT = "0xCbd735bC573e806D172fF0D7B0Ceac410D89818D" as const;

function account(partial: Partial<AccessAccount> & { address: `0x${string}` }): AccessAccount {
  return { label: "a", registryRoles: 0n, resolverRoles: 0n, keyRoles: {}, ...partial };
}

const owner = account({ address: OWNER, label: "owner", resolverRoles: COMPANY_RESOLVER_ROOT });
const endpointKey = account({
  address: ENDPOINT,
  label: "endpoint",
  keyRoles: { "agent-endpoint[mcp]": 1n << BigInt(ROLE_OFFSETS.SET_TEXT) },
});
const nobody = account({ address: "0x3333333333333333333333333333333333333333", label: "nobody" });
const all = [owner, endpointKey, nobody];

describe("effective access", () => {
  it("counts SET_TEXT at root as able to write any key, and SET_TEXT on the key as able to write that key", () => {
    expect(canWriteKey(owner, "agent-endpoint[mcp]")).toBe(true);
    expect(canWriteKey(owner, "agent-signer")).toBe(true);
    expect(canWriteKey(endpointKey, "agent-endpoint[mcp]")).toBe(true);
    expect(canWriteKey(endpointKey, "agent-signer")).toBe(false); // no root SET_TEXT, key role is per-key
    expect(canWriteKey(nobody, "agent-endpoint[mcp]")).toBe(false);
  });

  it("admin does not allow writing", () => {
    const adminOnly = account({
      address: OWNER,
      keyRoles: {},
      resolverRoles: 1n << (BigInt(ROLE_OFFSETS.SET_TEXT) + 128n),
    });
    expect(canWriteKey(adminOnly, "agent-endpoint[mcp]")).toBe(false);
    expect(accessSummary(adminOnly).join(" ")).toContain("Admin roles can grant or revoke; they do not allow writing.");
  });

  it("lists who can write a key", () => {
    expect(writers(all, "agent-endpoint[mcp]").map((a) => a.label)).toEqual(["owner", "endpoint"]);
    expect(writers(all, "agent-signer").map((a) => a.label)).toEqual(["owner"]);
    expect(accountLabels(writers(all, "nope"))).toBe("owner");
    expect(accountLabels([])).toBe("nobody");
  });

  it("finds root holders and upgraders", () => {
    expect(roots(all).resolver.map((a) => a.label)).toEqual(["owner"]);
    expect(upgraders(all).map((a) => a.label)).toEqual(["owner"]);
    const registryRoot = account({ address: OWNER, registryRoles: COMPANY_REGISTRY_ROOT });
    expect(roots([registryRoot, nobody]).registry.map((a) => a.label)).toEqual(["a"]);
  });

  it("renders a human summary", () => {
    const ownerLines = accessSummary(owner).join(" ");
    expect(ownerLines).toContain("every setter role and UPGRADE");
    expect(ownerLines).toContain("can write any record key");
    const endpointLines = accessSummary(endpointKey).join(" ");
    expect(endpointLines).toContain("On agent-endpoint[mcp]: SET_TEXT ×1");
    expect(endpointLines).not.toContain("Root on the resolver");
    expect(accessSummary(nobody)).toEqual(["No roles on this name or resolver."]);
  });
});
