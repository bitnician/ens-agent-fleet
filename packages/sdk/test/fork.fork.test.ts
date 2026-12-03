import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ethRegistrarAbi, mockUsdcAbi } from "../src/abi.js";
import { type Fork, startFork } from "./fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
let fork: Fork;

beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

describe("fork harness", () => {
  it("forks live Sepolia at the pinned block with the live registrar", async () => {
    expect(await fork.publicClient.getChainId()).toBe(11155111);
    expect(await fork.publicClient.getBlockNumber({ cacheTime: 0 })).toBeGreaterThanOrEqual(fork.block);
    const age = await fork.publicClient.readContract({
      address: fork.deployments.ens.ethRegistrar,
      abi: ethRegistrarAbi,
      functionName: "MIN_COMMITMENT_AGE",
    });
    expect(age).toBe(60n);
  });

  it("impersonated actors can send transactions", async () => {
    const wallet = await fork.actor(COMPANY);
    const usdc = fork.deployments.ens.mockUsdc;
    const hash = await wallet.writeContract({
      address: usdc,
      abi: mockUsdcAbi,
      functionName: "mint",
      args: [COMPANY, 1_000_000n],
      account: COMPANY,
      chain: wallet.chain,
    });
    expect((await fork.publicClient.waitForTransactionReceipt({ hash })).status).toBe("success");
    const balance = await fork.publicClient.readContract({
      address: usdc,
      abi: mockUsdcAbi,
      functionName: "balanceOf",
      args: [COMPANY],
    });
    expect(balance).toBeGreaterThanOrEqual(1_000_000n);
  }, 30_000);
});
