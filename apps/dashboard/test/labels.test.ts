import type { Address, PublicClient } from "viem";
import { describe, expect, it } from "vitest";
import { checkDistinctResolvers, labelFromName, lastLabel, splitLabel, toTarget } from "@/lib/namespace";

const ADDR = "0x1111111111111111111111111111111111111111" as Address;

describe("splitLabel", () => {
  it("accepts one normalized segment or nested segments", () => {
    expect(splitLabel("agent-a")).toEqual(["agent-a"]);
    expect(splitLabel("child.agent-a")).toEqual(["child", "agent-a"]);
    expect(splitLabel("agent-a.agentfleet.eth".replace(".agentfleet.eth", ""))).toEqual(["agent-a"]);
  });

  it("rejects empty, unnormalized, or comma-bearing labels", () => {
    expect(() => splitLabel("")).toThrow();
    expect(() => splitLabel("child..agent-a")).toThrow(); // empty segment
    expect(() => splitLabel("Agent-A")).toThrow(); // must be normalized
    expect(() => splitLabel("agent a")).toThrow();
    expect(() => splitLabel("agent-a,x")).toThrow(); // a comma list is not a label
  });
});

describe("toTarget", () => {
  it("parses the company itself", () => {
    expect(toTarget("agentfleet")).toEqual({ kind: "company", label: "agentfleet", name: "agentfleet.eth" });
    expect(toTarget("agentfleet.eth")).toEqual({ kind: "company", label: "agentfleet", name: "agentfleet.eth" });
    expect(toTarget(" agentfleet.eth ")).toEqual({ kind: "company", label: "agentfleet", name: "agentfleet.eth" });
  });

  it("parses agent labels and full names under the company", () => {
    expect(toTarget("agent-a")).toEqual({ kind: "agent", label: "agent-a", name: "agent-a.agentfleet.eth" });
    expect(toTarget("agent-a.agentfleet.eth")).toEqual({
      kind: "agent",
      label: "agent-a",
      name: "agent-a.agentfleet.eth",
    });
  });

  it("parses nested names under the company", () => {
    expect(toTarget("child.agent-a")).toEqual({
      kind: "agent",
      label: "child.agent-a",
      name: "child.agent-a.agentfleet.eth",
    });
    expect(toTarget("child.agent-a.agentfleet.eth")).toEqual({
      kind: "agent",
      label: "child.agent-a",
      name: "child.agent-a.agentfleet.eth",
    });
  });

  it("rejects names outside the company and invalid input", () => {
    expect(() => toTarget("foo.eth")).toThrow(/outside/);
    expect(() => toTarget("child.agent-a.foo.eth")).toThrow(/outside/);
    expect(() => toTarget("")).toThrow();
    expect(toTarget("Agent-A").name).toBe("agent-a.agentfleet.eth"); // ENS names are case-insensitive; normalized
    expect(() => splitLabel("Agent-A")).toThrow(); // splitLabel itself requires an already-normalized label
    expect(() => toTarget("agent-a.agentfleet.eth,x")).toThrow();
  });
});

describe("label helpers", () => {
  it("recovers the label under the company", () => {
    expect(labelFromName("agent-a.agentfleet.eth")).toBe("agent-a");
    expect(labelFromName("child.agent-a.agentfleet.eth")).toBe("child.agent-a");
    expect(() => labelFromName("agent-a.other.eth")).toThrow();
  });

  it("takes the last segment", () => {
    expect(lastLabel("child.agent-a")).toBe("agent-a");
    expect(lastLabel("agent-a")).toBe("agent-a");
  });
});

describe("checkDistinctResolvers", () => {
  const client = {} as PublicClient;

  it("returns ok for an empty set", async () => {
    const result = await checkDistinctResolvers(client, []);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.resolvers.size).toBe(0);
  });

  it("wraps a throwing invariant check as a result", async () => {
    const ok = await checkDistinctResolvers(
      client,
      [{ name: "a", registry: ADDR }],
      async () => new Map([["a", ADDR]]),
    );
    expect(ok.ok).toBe(true);
    const bad = await checkDistinctResolvers(client, [{ name: "a", registry: ADDR }], async () => {
      throw new Error("duplicate resolver");
    });
    expect(bad).toEqual({ ok: false, reason: "duplicate resolver" });
  });
});
