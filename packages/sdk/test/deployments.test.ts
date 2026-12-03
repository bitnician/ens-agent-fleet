import { describe, expect, it } from "vitest";
import { getDeployments, parseDeployments } from "../src/deployments.js";

describe("deployments loader", () => {
  it("loads Sepolia with checksummed ENS addresses", () => {
    const d = getDeployments(11155111);
    expect(d.chainId).toBe(11155111);
    for (const address of Object.values(d.ens)) expect(address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(d.ens.verifiableFactory).not.toBe(d.ens.verifiableFactory.toLowerCase());
  });

  it("throws for a chain without a deployments file", () => {
    expect(() => getDeployments(1)).toThrow(/no deployments for chain 1/);
  });

  it("rejects a malformed address", () => {
    const bad = structuredClone(getDeployments(11155111)) as unknown as { ens: Record<string, string> };
    bad.ens.ethRegistry = "0x1234";
    expect(() => parseDeployments(bad, 11155111)).toThrow(/ens.ethRegistry/);
  });

  it("rejects a file whose chainId does not match", () => {
    expect(() => parseDeployments(getDeployments(11155111), 1)).toThrow(/chainId/);
  });
});
