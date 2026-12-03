// Acceptance criterion 1: the company registers `<label>.eth` and attaches its UserRegistry.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ethRegistrarAbi, ethRegistryAbi, userRegistryAbi } from "../../src/abi.js";
import { deployCompanyRegistry, registerCompany } from "../../src/admin/index.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

const skipCommitmentAge = async (seconds: bigint) => {
  await fork.testClient.increaseTime({ seconds: Number(seconds) + 1 });
  await fork.testClient.mine({ blocks: 1 });
};

describe("registerCompany", () => {
  it("registers <label>.eth with the company registry as subregistry and links it back as parent", async () => {
    const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(COMPANY) };
    const { deployments } = fork;
    const label = `fleet${Date.now()}`;
    const { registry } = await deployCompanyRegistry(clients, { deployments });
    const out = await registerCompany(clients, { deployments, label, registry, waitForCommitment: skipCommitmentAge });

    expect(out.name).toBe(`${label}.eth`);
    expect(Object.values(out.hashes)).toHaveLength(5);
    const read = fork.publicClient.readContract;
    const { ens } = deployments;
    expect(
      await read({ address: ens.ethRegistry, abi: ethRegistryAbi, functionName: "getSubregistry", args: [label] }),
    ).toBe(registry);
    expect(await read({ address: registry, abi: userRegistryAbi, functionName: "getParent" })).toEqual([
      ens.ethRegistry,
      label,
    ]);
    expect(
      await read({ address: ens.ethRegistrar, abi: ethRegistrarAbi, functionName: "isAvailable", args: [label] }),
    ).toBe(false);

    const again = registerCompany(clients, { deployments, label, registry, waitForCommitment: skipCommitmentAge });
    await expect(again).rejects.toThrow(/is not available/);
  }, 120_000);
});
