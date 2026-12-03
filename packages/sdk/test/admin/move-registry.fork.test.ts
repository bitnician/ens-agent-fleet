// Repointing `<company>.eth` at a new company registry (e.g. one whose root grant gained a role).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ethRegistryAbi, userRegistryAbi } from "../../src/abi.js";
import { createAgent, deployCompanyRegistry, moveCompanyRegistry } from "../../src/admin/index.js";
import { TEXT_KEYS } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const agentOpts = {
  label: "agent-a",
  identity: "0x00000000000000000000000000000000001d0001",
  endpointKey: "0x00000000000000000000000000000000e7d9000a",
} as const;
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

describe("moveCompanyRegistry", () => {
  it("points company.eth at the new registry; old entries stop resolving", async () => {
    const company = await setupCompany(fork, COMPANY);
    const { deployments } = fork;
    const universalResolverAddress = deployments.ens.universalResolver;
    const context = (name: string) =>
      fork.publicClient.getEnsText({ name, key: TEXT_KEYS.CONTEXT, universalResolverAddress });
    const base = { deployments, companyName: company.name, ...agentOpts };
    const old = await createAgent(company.clients, { ...base, registry: company.registry, context: "Old" });
    expect(await context(old.name)).toBe("Old");

    const { registry } = await deployCompanyRegistry(company.clients, { deployments });
    const label = company.name.replace(/\.eth$/, "");
    await moveCompanyRegistry(company.clients, { deployments, label, registry });

    const read = fork.publicClient.readContract;
    expect(
      await read({
        address: deployments.ens.ethRegistry,
        abi: ethRegistryAbi,
        functionName: "getSubregistry",
        args: [label],
      }),
    ).toBe(registry);
    expect(await read({ address: registry, abi: userRegistryAbi, functionName: "getParent" })).toEqual([
      deployments.ens.ethRegistry,
      label,
    ]);
    expect(await context(old.name)).toBeNull();

    await createAgent(company.clients, { ...base, registry, context: "New" });
    expect(await context(old.name)).toBe("New");
  }, 240_000);
});
