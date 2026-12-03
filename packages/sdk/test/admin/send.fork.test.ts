import { zeroAddress, zeroHash } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ethRegistrarAbi, mockUsdcAbi } from "../../src/abi.js";
import { send } from "../../src/admin/index.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

describe("send", () => {
  it("returns the simulated result and the tx hash of a mined tx", async () => {
    const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(COMPANY) };
    const { result, hash } = await send(clients, {
      address: fork.deployments.ens.mockUsdc,
      abi: mockUsdcAbi,
      functionName: "approve",
      args: [COMPANY, 1n],
    });
    expect(result).toBe(true);
    expect((await fork.publicClient.getTransactionReceipt({ hash })).status).toBe("success");
  }, 30_000);

  it("throws before broadcasting when the call would revert", async () => {
    const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(COMPANY) };
    const nonce = await fork.publicClient.getTransactionCount({ address: COMPANY });
    const uncommitted = send(clients, {
      address: fork.deployments.ens.ethRegistrar,
      abi: ethRegistrarAbi,
      functionName: "register",
      args: ["never-committed-xyz", COMPANY, zeroHash, zeroAddress, zeroAddress, 31536000n, zeroAddress, zeroHash],
    });
    await expect(uncommitted).rejects.toThrow(/revert/i);
    expect(await fork.publicClient.getTransactionCount({ address: COMPANY })).toBe(nonce);
  }, 30_000);
});
