import { describe, expect, it } from "vitest";
import { type Project, replaceCompany } from "../lib/project.js";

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
