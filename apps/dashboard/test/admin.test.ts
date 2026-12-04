import { describe, expect, it } from "vitest";
import { encodeEvmAddress } from "@fleet/sdk";
import {
  EAC_CANNOT_GRANT_ROLES,
  EAC_UNAUTHORIZED_ACCOUNT_ROLES,
  humanError,
  isHttpsUrl,
  isSingleNormalizedLabel,
  validateTextRecord,
} from "@/lib/admin";

describe("humanError", () => {
  it("maps EACUnauthorizedAccountRoles 0x4b27a133", () => {
    const e = humanError({ name: "ContractFunctionRevertedError", message: `reverted ${EAC_UNAUTHORIZED_ACCOUNT_ROLES}` });
    expect(e.message).toMatch(/not authorized/i);
    expect(e.raw).toContain(EAC_UNAUTHORIZED_ACCOUNT_ROLES);
  });

  it("maps error name EACUnauthorizedAccountRoles", () => {
    const e = humanError({ data: { errorName: "EACUnauthorizedAccountRoles", args: [0n, 0n, "0x0"] } });
    expect(e.message).toMatch(/not authorized/i);
  });

  it("maps EACCannotGrantRoles 0xd1a3b355", () => {
    const e = humanError({ message: `execution reverted ${EAC_CANNOT_GRANT_ROLES}` });
    expect(e.message).toMatch(/cannot grant/i);
    expect(e.message).toMatch(/15 holders|admin/i);
  });

  it("maps error name EACCannotGrantRoles", () => {
    expect(humanError({ data: { errorName: "EACCannotGrantRoles" } }).message).toMatch(/cannot grant/i);
  });

  it("maps wallet rejection 4001 (incl. nested cause)", () => {
    expect(humanError({ code: 4001, message: "x" }).message).toMatch(/rejected/i);
    expect(humanError({ message: "outer", cause: { code: 4001 } }).message).toMatch(/rejected/i);
    expect(humanError({ name: "UserRejectedRequestError", message: "user rejected" }).message).toMatch(/rejected/i);
  });

  it("keeps the raw error behind the message and never throws", () => {
    const e = humanError(new Error("boom\nmore detail"));
    expect(e.message).toBe("boom");
    expect(e.raw).toContain("boom");
    expect(() => humanError(undefined)).not.toThrow();
    expect(() => humanError(123)).not.toThrow();
  });
});

describe("validateTextRecord", () => {
  const signer = encodeEvmAddress(11155111, "0x9b36cb589d54369dcADFF53c868f1cbD7c8C57E7");

  it("requires a non-empty trimmed key", () => {
    expect(() => validateTextRecord("", "x")).toThrow();
    expect(() => validateTextRecord(" key", "x")).toThrow();
    expect(() => validateTextRecord("key ", "x")).toThrow();
    expect(() => validateTextRecord("key\n", "x")).toThrow();
  });

  it("empty value clears any record", () => {
    expect(() => validateTextRecord("agent-endpoint[mcp]", "")).not.toThrow();
    expect(() => validateTextRecord("agent-signer", "")).not.toThrow();
    expect(() => validateTextRecord("anything", "")).not.toThrow();
  });

  it("agent-endpoint[mcp] must be https when non-empty", () => {
    expect(() => validateTextRecord("agent-endpoint[mcp]", "https://agent.example/mcp")).not.toThrow();
    expect(() => validateTextRecord("agent-endpoint[mcp]", "http://agent.example/mcp")).toThrow(/https/);
    expect(() => validateTextRecord("agent-endpoint[mcp]", "not a url")).toThrow();
    expect(() => validateTextRecord("agent-endpoint[mcp]", "https://")).toThrow();
  });

  it("agent-signer must be ERC-7930 when non-empty", () => {
    expect(() => validateTextRecord("agent-signer", signer)).not.toThrow();
    expect(() => validateTextRecord("agent-signer", "0x9b36cb589d54369dcADFF53c868f1cbD7c8C57E7")).toThrow(/ERC-7930/);
    expect(() => validateTextRecord("agent-signer", "nothex")).toThrow();
  });

  it("other keys accept any string value", () => {
    expect(() => validateTextRecord("agent-context", "anything goes")).not.toThrow();
  });
});

describe("isHttpsUrl", () => {
  it("only https", () => {
    expect(isHttpsUrl("https://a.example/mcp")).toBe(true);
    expect(isHttpsUrl("http://a.example")).toBe(false);
    expect(isHttpsUrl("ftp://a.example")).toBe(false);
    expect(isHttpsUrl("nope")).toBe(false);
  });
});

describe("isSingleNormalizedLabel", () => {
  it("single normalized segment, no dot/comma", () => {
    expect(isSingleNormalizedLabel("agent-c")).toBe(true);
    expect(isSingleNormalizedLabel("agent-a.x")).toBe(false);
    expect(isSingleNormalizedLabel("Agent-A")).toBe(false);
    expect(isSingleNormalizedLabel("agent a")).toBe(false);
    expect(isSingleNormalizedLabel("agent-a,")).toBe(false);
    expect(isSingleNormalizedLabel("")).toBe(false);
  });
});
