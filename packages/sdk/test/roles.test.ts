import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import {
  adminOf,
  COMPANY_REGISTRY_ROOT,
  COMPANY_RESOLVER_ROOT,
  REGISTRY_ROLES,
  RESOLVER_ROLES,
  TEXT_KEYS,
  textKeyResource,
} from "../src/roles.js";

describe("roles", () => {
  it("all resolver setter roles are 0x11111111 and include SET_DATA", () => {
    expect(RESOLVER_ROLES.ALL_SETTERS).toBe(0x11111111n);
    expect(RESOLVER_ROLES.ALL_SETTERS & RESOLVER_ROLES.SET_DATA).toBe(RESOLVER_ROLES.SET_DATA);
    expect(RESOLVER_ROLES.SET_TEXT).toBe(1n << 4n);
  });

  it("admin of a role is the role shifted into the upper 128 bits", () => {
    expect(adminOf(RESOLVER_ROLES.SET_TEXT)).toBe(1n << 132n);
  });

  it("company registry root holds six registry roles, UNREGISTER included, and their admins", () => {
    const base = 0x1111101n; // REGISTRAR, SET_PARENT, UNREGISTER, RENEW, SET_SUBREGISTRY, SET_RESOLVER
    expect(COMPANY_REGISTRY_ROOT).toBe(base | (base << 128n));
    expect(COMPANY_REGISTRY_ROOT & REGISTRY_ROLES.UNREGISTER).toBe(REGISTRY_ROLES.UNREGISTER);
  });

  it("company resolver root holds every setter, UPGRADE, and their admins", () => {
    const base = 0x11111111n | (1n << 124n);
    expect(COMPANY_RESOLVER_ROOT).toBe(base | (base << 128n));
  });

  it("a text key's resource is keccak256 of the key", () => {
    expect(textKeyResource(TEXT_KEYS.ENDPOINT_MCP)).toBe(BigInt(keccak256(toBytes("agent-endpoint[mcp]"))));
  });
});
