import { zeroAddress } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { userRegistryAbi, verifiableFactoryAbi } from "../../src/abi.js";
import { deployCompanyRegistry, send } from "../../src/admin/index.js";
import { COMPANY_REGISTRY_ROOT } from "../../src/roles.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const STRANGER = "0x000000000000000000000000000000000057a9e7";
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

describe("deployCompanyRegistry", () => {
  it("deploys a verified UserRegistry proxy with the company as root", async () => {
    const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(COMPANY) };
    const { registry, salt } = await deployCompanyRegistry(clients, { deployments: fork.deployments });
    const { ens } = fork.deployments;
    const read = fork.publicClient.readContract;

    expect(
      await read({
        address: ens.verifiableFactory,
        abi: verifiableFactoryAbi,
        functionName: "verifyContract",
        args: [registry],
      }),
    ).toBe(ens.userRegistryImpl);
    expect(
      await read({
        address: ens.verifiableFactory,
        abi: verifiableFactoryAbi,
        functionName: "predictProxyAddress",
        args: [COMPANY, salt],
      }),
    ).toBe(registry);
    expect(await read({ address: registry, abi: userRegistryAbi, functionName: "roles", args: [0n, COMPANY] })).toBe(
      COMPANY_REGISTRY_ROOT,
    );
  }, 60_000);

  it("only the company can register names in it", async () => {
    const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(COMPANY) };
    const { registry } = await deployCompanyRegistry(clients, { deployments: fork.deployments });
    const stranger = { publicClient: fork.publicClient, walletClient: await fork.actor(STRANGER) };
    const register = send(stranger, {
      address: registry,
      abi: userRegistryAbi,
      functionName: "register",
      args: ["agent-x", STRANGER, zeroAddress, zeroAddress, 0n, 2n ** 64n - 1n],
    });
    await expect(register).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 60_000);
});
