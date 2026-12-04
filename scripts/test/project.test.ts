import { describe, expect, it } from "vitest";
import {
  type AttackDemo,
  activeChildren,
  directoryLabels,
  forkFileFor,
  type Project,
  replaceCompany,
  setAttackDemo,
} from "../lib/project.js";

const oldCompany = {
  name: "fleet.eth",
  label: "fleet",
  registry: "0x00000000000000000000000000000000000000a1",
} as const;
const newCompany = { ...oldCompany, registry: "0x00000000000000000000000000000000000000a2" } as const;
const agent = {
  name: "agent-a.fleet.eth",
  resolver: "0x00000000000000000000000000000000000000b1",
  identity: "0x00000000000000000000000000000000000000c1",
  endpointKey: "0x00000000000000000000000000000000000000d1",
} as const;

describe("replaceCompany", () => {
  it("moves the old company and its agents under previous instead of dropping them", () => {
    const before: Project = { company: oldCompany, agents: { "agent-a": agent } };
    const after = replaceCompany(before, newCompany, "2026-12-03T00:00:00.000Z");
    expect(after.company).toEqual(newCompany);
    expect(after.agents).toEqual({});
    expect(after.previous).toEqual([
      { company: oldCompany, agents: { "agent-a": agent }, replacedAt: "2026-12-03T00:00:00.000Z" },
    ]);
  });

  it("keeps earlier archives and adds nothing when there was no company", () => {
    const archived = { company: oldCompany, agents: {}, replacedAt: "x" };
    expect(replaceCompany({ previous: [archived] }, newCompany, "y").previous).toEqual([archived]);
    const twice = replaceCompany({ company: oldCompany, agents: {}, previous: [archived] }, newCompany, "y");
    expect(twice.previous).toHaveLength(2);
  });
});

describe("activeChildren", () => {
  const sub = "0x00000000000000000000000000000000000000e1" as const;
  const agents = {
    "agent-a": { ...agent, subregistry: sub },
    "agent-b": { ...agent, name: "agent-b.fleet.eth" },
    "child.agent-a": { ...agent, name: "child.agent-a.fleet.eth", registry: sub },
    "old.agent-a": { ...agent, name: "old.agent-a.fleet.eth", registry: sub, retired: true },
  };

  it("lists the active agents in the parent's child registry", () => {
    expect(activeChildren(agents, "agent-a")).toEqual(["child.agent-a"]);
  });

  it("is empty for an agent without a child registry", () => {
    expect(activeChildren(agents, "agent-b")).toEqual([]);
  });
});

describe("directoryLabels", () => {
  it("lists active agents, nested ones included, and leaves retired ones out", () => {
    const agents = {
      "agent-b": agent,
      "child.agent-a": agent,
      "agent-a": agent,
      "agent-old": { ...agent, retired: true },
    };
    expect(directoryLabels(agents)).toEqual(["agent-a", "agent-b", "child.agent-a"]);
  });
});

describe("forkFileFor", () => {
  it("gives each fork its own project copy, stable for the same fork", () => {
    const a = forkFileFor("http://127.0.0.1:8545", 100n, "/tmp");
    expect(forkFileFor("http://127.0.0.1:8545", 100n, "/tmp")).toBe(a);
    expect(forkFileFor("http://127.0.0.1:8545", 101n, "/tmp")).not.toBe(a);
    expect(forkFileFor("http://127.0.0.1:8546", 100n, "/tmp")).not.toBe(a);
    expect(a).toMatch(/^\/tmp\/ens-agent-fleet-fork-sepolia-100-[0-9a-f]{12}\.json$/);
  });
});

describe("setAttackDemo", () => {
  const demo: AttackDemo = {
    company: { name: "sharedfleet.eth", label: "sharedfleet", registry: "0x00000000000000000000000000000000000000f1" },
    shared: {
      resolver: "0x00000000000000000000000000000000000000f2",
      agents: { "shared-a": { name: "shared-a.sharedfleet.eth", endpointKey: agent.endpointKey } },
    },
    isolated: { agents: { "iso-a": { ...agent, name: "iso-a.sharedfleet.eth" } } },
  };

  it("adds the demo and leaves the company, its agents and the directory untouched", () => {
    const before: Project = { company: oldCompany, agents: { "agent-a": agent } };
    const after = setAttackDemo(before, demo);
    expect(after.attackDemo).toEqual(demo);
    expect(after.company).toBe(before.company);
    expect(after.agents).toBe(before.agents);
    expect(directoryLabels(after.agents ?? {})).toEqual(["agent-a"]);
  });

  it("refuses to replace a recorded demo", () => {
    expect(() => setAttackDemo({ attackDemo: demo }, demo)).toThrow(/already recorded \(sharedfleet.eth\)/);
  });
});
