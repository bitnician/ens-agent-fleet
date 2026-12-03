import { decodeFunctionData } from "viem";
import { describe, expect, it } from "vitest";
import { forbiddenWrites } from "../lib/proofs.js";

const agent = {
  name: "agent-a.fleet.eth",
  resolver: "0x00000000000000000000000000000000000000b1",
  identity: "0x00000000000000000000000000000000000000c1",
  endpointKey: "0x00000000000000000000000000000000000000d1",
} as const;
const other = { ...agent, name: "agent-b.fleet.eth", resolver: "0x00000000000000000000000000000000000000b2" } as const;
const writes = forbiddenWrites({
  label: "agent-a",
  agent,
  registry: "0x00000000000000000000000000000000000000a1",
  key: agent.endpointKey,
  other: { label: "agent-b", agent: other },
});

describe("forbiddenWrites", () => {
  it("covers own addr, own signer, own resolver change and the other agent's endpoint", () => {
    expect(writes.map((w) => w.call.functionName)).toEqual(
      expect.arrayContaining(["setAddress", "setText", "setResolver"]),
    );
    expect(writes.some((w) => w.call.address === other.resolver)).toBe(true);
  });

  it("tries to grant roles on its own resolver, to itself and onward", () => {
    const grants = writes.filter((w) => w.call.address === agent.resolver && w.call.functionName.startsWith("grant"));
    expect(grants.map((w) => w.call.functionName).sort()).toEqual(["grantRootRoles", "grantSetterRoles"]);
    for (const g of grants) expect(g.errors).toContain("EACCannotGrantRoles");
    const setter = grants.find((g) => g.call.functionName === "grantSetterRoles");
    if (!setter) throw new Error("no grantSetterRoles write");
    const [setterCalldata] = setter.call.args as [`0x${string}`];
    const decoded = decodeFunctionData({ abi: setter.call.abi, data: setterCalldata });
    expect(decoded.functionName).toBe("setText");
  });

  it("works without another agent", () => {
    const solo = forbiddenWrites({ label: "agent-a", agent, registry: agent.resolver, key: agent.endpointKey });
    expect(solo.every((w) => w.call.address !== other.resolver)).toBe(true);
  });
});
