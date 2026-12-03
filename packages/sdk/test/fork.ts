// Anvil fork of live Sepolia for tests. Accounts are impersonated: no private key or real funds are involved.
import { type ChildProcess, spawn } from "node:child_process";
import {
  type Address,
  createPublicClient,
  createTestClient,
  createWalletClient,
  http,
  type PublicClient,
  parseEther,
  type WalletClient,
} from "viem";
import { sepolia } from "viem/chains";
import { getDeployments } from "../src/deployments.js";

const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";

export type Fork = Awaited<ReturnType<typeof startFork>>;

/** Starts anvil forked at head - 20 (public RPCs fail at the head). One port per vitest worker. */
export async function startFork() {
  const live = createPublicClient({ chain: sepolia, transport: http(RPC) });
  const block = (await live.getBlockNumber({ cacheTime: 0 })) - 20n;
  const port = 8600 + Number(process.env.VITEST_POOL_ID ?? 0);
  const args = ["--fork-url", RPC, "--fork-block-number", String(block), "--port", String(port), "--silent"];
  const proc: ChildProcess = spawn("anvil", args, { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  const transport = http(url);
  const publicClient = createPublicClient({ chain: sepolia, transport }) as PublicClient;
  const testClient = createTestClient({ mode: "anvil", chain: sepolia, transport });
  for (let i = 0; ; i++) {
    try {
      await publicClient.getChainId();
      break;
    } catch {
      if (i === 150) {
        proc.kill();
        throw new Error("anvil did not start");
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  /** Impersonates `address`, funds it with 10 ETH and returns a wallet client acting as it. */
  async function actor(address: Address): Promise<WalletClient> {
    await testClient.impersonateAccount({ address });
    await testClient.setBalance({ address, value: parseEther("10") });
    return createWalletClient({ account: address, chain: sepolia, transport });
  }

  return {
    url,
    block,
    publicClient,
    testClient,
    actor,
    deployments: getDeployments(sepolia.id),
    stop: () => proc.kill(),
  };
}
