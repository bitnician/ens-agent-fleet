// listAgents reads agent-directory on the company name and applies every verifier rule to each entry.
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAgent, deployCompanyResolver } from "../../src/admin/index.js";
import { listAgents } from "../../src/resolve.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const IDENTITY = "0x00000000000000000000000000000000001d0001" as Address;

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  const common = { deployments: fork.deployments, registry: company.registry, companyName: company.name };
  for (const label of ["agent-a", "agent-b"]) {
    await createAgent(company.clients, {
      ...common,
      label,
      context: `Agent ${label}`,
      identity: IDENTITY,
      endpointKey: "0x00000000000000000000000000000000e7d9000a",
    });
  }
}, 240_000);
afterAll(() => fork?.stop());

describe("listAgents", () => {
  it("throws while the company name has no resolver of its own", async () => {
    await expect(listAgents(fork.publicClient, company.name)).rejects.toThrow(/has no resolver/);
  });

  it("resolves listed agents and keeps entries that fail a rule, with the reason", async () => {
    await deployCompanyResolver(company.clients, {
      deployments: fork.deployments,
      label: company.name.replace(/\.eth$/, ""),
      agents: ["agent-a", "agent-b", "evil.agent-a", "ghost"],
    });
    const { company: name, agents, blockNumber } = await listAgents(fork.publicClient, company.name);
    expect(name).toBe(company.name);
    expect(agents.map((a) => a.name)).toEqual(
      ["agent-a", "agent-b", "evil.agent-a", "ghost"].map((l) => `${l}.${company.name}`),
    );
    expect(agents[0]).toMatchObject({
      agent: { context: "Agent agent-a", signer: { address: IDENTITY }, blockNumber },
    });
    expect(agents[1]).toMatchObject({ agent: { context: "Agent agent-b" } });
    // evil.agent-a inherits agent-a's resolver; ghost inherits the company's: neither is an agent.
    expect(agents[2]).toMatchObject({ rejected: expect.stringMatching(/no resolver of its own/) });
    expect(agents[3]).toMatchObject({ rejected: expect.stringMatching(/no resolver of its own/) });
  }, 120_000);
});
