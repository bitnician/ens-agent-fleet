// Invariant: every agent name has its own registry entry, and no two names share a resolver (nested included).
import { labelhash } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { userRegistryAbi } from "../../src/abi.js";
import { assertDistinctResolvers, createAgent, send } from "../../src/admin/index.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let entries: { name: string; registry: `0x${string}` }[];

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  const base = { deployments: fork.deployments, registry: company.registry, companyName: company.name };
  const keys = { identity: "0x00000000000000000000000000000000001d0001", context: "Test agent" } as const;
  for (const [label, endpointKey] of [
    ["agent-a", "0x00000000000000000000000000000000e7d9000a"],
    ["agent-b", "0x00000000000000000000000000000000e7d9000b"],
  ] as const) {
    await createAgent(company.clients, { ...base, ...keys, label, endpointKey });
  }
  entries = ["agent-a", "agent-b"].map((l) => ({ name: `${l}.${company.name}`, registry: company.registry }));
}, 240_000);
afterAll(() => fork?.stop());

describe("assertDistinctResolvers", () => {
  it("passes for agents with their own resolvers and returns them", async () => {
    const resolvers = await assertDistinctResolvers(fork.publicClient, entries);
    expect(new Set(resolvers.values()).size).toBe(2);
  }, 60_000);

  it("refuses a name with no entry of its own (it would inherit a parent's resolver)", async () => {
    const ghost = { name: `ghost.agent-a.${company.name}`, registry: company.registry };
    await expect(assertDistinctResolvers(fork.publicClient, [...entries, ghost])).rejects.toThrow(
      /no resolver of its own/,
    );
  }, 60_000);

  it("refuses two names sharing a resolver", async () => {
    const shared = await fork.publicClient.readContract({
      address: company.registry,
      abi: userRegistryAbi,
      functionName: "getResolver",
      args: ["agent-a"],
    });
    await send(company.clients, {
      address: company.registry,
      abi: userRegistryAbi,
      functionName: "setResolver",
      args: [BigInt(labelhash("agent-b")), shared],
    });
    await expect(assertDistinctResolvers(fork.publicClient, entries)).rejects.toThrow(/share resolver/);
  }, 60_000);
});
