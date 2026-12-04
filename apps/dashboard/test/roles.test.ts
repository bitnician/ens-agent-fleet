import { COMPANY_REGISTRY_ROOT, COMPANY_RESOLVER_ROOT } from "@fleet/sdk";
import { describe, expect, it } from "vitest";
import {
  decodeRoles,
  describeRoles,
  formatChips,
  hasRole,
  holdsAll,
  holdsRegistryRoot,
  holdsResolverRoot,
  REGISTRY_ROLE_DEFS,
  RESOLVER_ROLE_DEFS,
  ROLE_OFFSETS,
  roleChips,
} from "@/lib/roles";

describe("nibble decoding", () => {
  it("reads a 4-bit counter at the role offset, not a single bit", () => {
    const roles = 3n << 4n; // SET_TEXT counter = 3 on a resolver key
    const [setText] = decodeRoles(roles, [{ name: "SET_TEXT", offset: ROLE_OFFSETS.SET_TEXT, hint: "" }]);
    expect(setText.count).toBe(3);
    expect(setText.adminCount).toBe(0);
  });

  it("reads the admin counter at offset + 128", () => {
    const roles = (1n << 4n) | (2n << (4n + 128n)); // one holder + two SET_TEXT admins
    const [setText] = decodeRoles(roles, [{ name: "SET_TEXT", offset: ROLE_OFFSETS.SET_TEXT, hint: "" }]);
    expect(setText.count).toBe(1);
    expect(setText.adminCount).toBe(2);
  });

  it("treats a role constant like 1n << 4n as count 1, not a bitmask test", () => {
    expect(hasRole(1n << 4n, ROLE_OFFSETS.SET_TEXT)).toBe(true);
    expect(hasRole(2n << 4n, ROLE_OFFSETS.SET_TEXT)).toBe(true); // count 2 still means held
    expect(hasRole(1n << (4n + 128n), ROLE_OFFSETS.SET_TEXT)).toBe(false); // admin only does not allow writing
  });
});

describe("role tables", () => {
  it("names every registry role at its offset", () => {
    expect(REGISTRY_ROLE_DEFS.map((d) => [d.name, d.offset])).toEqual([
      ["REGISTRAR", 0],
      ["SET_PARENT", 8],
      ["UNREGISTER", 12],
      ["RENEW", 16],
      ["SET_SUBREGISTRY", 20],
      ["SET_RESOLVER", 24],
    ]);
  });

  it("names every resolver role, including CAN_NAME and UPGRADE", () => {
    expect(RESOLVER_ROLE_DEFS.map((d) => d.name)).toEqual([
      "SET_ADDRESS",
      "SET_TEXT",
      "SET_CONTENTHASH",
      "SET_ABI",
      "SET_INTERFACE",
      "SET_NAME",
      "SET_DATA",
      "SET_LINK",
      "CAN_NAME",
      "UPGRADE",
    ]);
    expect(ROLE_OFFSETS.CAN_NAME).toBe(120);
    expect(ROLE_OFFSETS.UPGRADE).toBe(124);
    expect(RESOLVER_ROLE_DEFS.find((d) => d.name === "CAN_NAME")?.offset).toBe(120);
    expect(RESOLVER_ROLE_DEFS.find((d) => d.name === "UPGRADE")?.offset).toBe(124);
  });
});

describe("root bitmaps", () => {
  it("COMPANY_REGISTRY_ROOT implies every registry role and its admin", () => {
    expect(holdsRegistryRoot(COMPANY_REGISTRY_ROOT)).toBe(true);
    expect(holdsRegistryRoot(COMPANY_REGISTRY_ROOT & ~1n)).toBe(false);
    expect(holdsAll(1n, 1n)).toBe(true);
    expect(holdsAll(1n, 1n | 2n)).toBe(false);
  });

  it("COMPANY_RESOLVER_ROOT implies every resolver setter + UPGRADE and their admins", () => {
    expect(holdsResolverRoot(COMPANY_RESOLVER_ROOT)).toBe(true);
    expect(holdsResolverRoot(1n << 4n)).toBe(false);
  });
});

describe("chips", () => {
  it("renders one chip per held role and one per admin, with a hint", () => {
    const roles = (1n << 4n) | (1n << (8n + 128n)); // SET_TEXT held + SET_CONTENTHASH admin
    const chips = roleChips(roles, RESOLVER_ROLE_DEFS);
    expect(chips).toContainEqual({ name: "SET_TEXT", admin: false, count: 1, hint: "write text records" });
    expect(chips).toContainEqual({ name: "SET_CONTENTHASH", admin: true, count: 1, hint: "write content hashes" });
    expect(formatChips(chips)).toContain("SET_TEXT ×1");
    expect(formatChips(chips)).toContain("admin SET_CONTENTHASH ×1");
  });

  it("describes no roles for a zero bitmap", () => {
    expect(roleChips(0n, RESOLVER_ROLE_DEFS)).toEqual([]);
    expect(describeRoles(0n, RESOLVER_ROLE_DEFS)).toBe("no roles");
  });
});
