// The company can unregister an agent's reserved entry: the name stops resolving (needs UNREGISTER in its root grant).
import { labelhash, zeroAddress } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { userRegistryAbi } from "../../src/abi.js";
import { createAgent, send } from "../../src/admin/index.js";
import { TEXT_KEYS } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

describe("company registry", () => {
  it("lets the company unregister a reserved agent entry", async () => {
    const company = await setupCompany(fork, COMPANY);
    const agent = await createAgent(company.clients, {
      deployments: fork.deployments,
      registry: company.registry,
      companyName: company.name,
      label: "agent-a",
      context: "Test agent",
      identity: "0x00000000000000000000000000000000001d0001",
      endpointKey: "0x00000000000000000000000000000000e7d9000a",
    });
    const universalResolverAddress = fork.deployments.ens.universalResolver;
    const context = () =>
      fork.publicClient.getEnsText({ name: agent.name, key: TEXT_KEYS.CONTEXT, universalResolverAddress });
    expect(await context()).toBe("Test agent");

    await send(company.clients, {
      address: company.registry,
      abi: userRegistryAbi,
      functionName: "unregister",
      args: [BigInt(labelhash("agent-a"))],
    });
    const getResolver = { address: company.registry, abi: userRegistryAbi, functionName: "getResolver" } as const;
    expect(await fork.publicClient.readContract({ ...getResolver, args: ["agent-a"] })).toBe(zeroAddress);
    expect(await context()).toBeNull();
  }, 180_000);
});
