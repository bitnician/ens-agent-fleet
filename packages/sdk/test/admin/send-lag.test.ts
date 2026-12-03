// send against a load-balanced RPC whose nodes lag: simulations and gas estimates must be pinned to the block of the
// previous receipt, and the nonce must not go backwards.
import type { PublicClient, WalletClient } from "viem";
import { describe, expect, it, vi } from "vitest";
import { mockUsdcAbi } from "../../src/abi.js";
import { send } from "../../src/admin/index.js";

const ACCOUNT = "0x00000000000000000000000000000000c0a1be11";
const call = { address: ACCOUNT, abi: mockUsdcAbi, functionName: "approve", args: [ACCOUNT, 1n] } as const;

function laggingClients(opts: { failFirstPinnedReads?: number; head?: bigint } = {}) {
  let block = 100n;
  let failures = opts.failFirstPinnedReads ?? 0;
  const pinned = (blockNumber: bigint | undefined) => {
    if (blockNumber !== undefined && failures-- > 0) throw new Error("header not found");
  };
  const publicClient = {
    simulateContract: vi.fn(async (args: { blockNumber?: bigint }) => {
      pinned(args.blockNumber);
      return { request: { ...args }, result: true };
    }),
    estimateContractGas: vi.fn(async (args: { blockNumber?: bigint }) => {
      pinned(args.blockNumber);
      return 50_000n;
    }),
    // A lagging node: its head stays at 100 (unless set) and its nonce from before any of our txs.
    getBlockNumber: vi.fn(async () => opts.head ?? 100n),
    getTransactionCount: vi.fn(async () => 7),
    waitForTransactionReceipt: vi.fn(async () => ({ status: "success", blockNumber: ++block })),
  };
  const sent: { nonce: number; gas: bigint }[] = [];
  const walletClient = {
    account: { address: ACCOUNT, type: "json-rpc" },
    writeContract: vi.fn(async (req: { nonce: number; gas: bigint }) => {
      sent.push({ nonce: req.nonce, gas: req.gas });
      return `0x${String(sent.length).padStart(64, "0")}`;
    }),
  };
  return {
    clients: {
      publicClient: publicClient as unknown as PublicClient,
      walletClient: walletClient as unknown as WalletClient,
    },
    publicClient,
    sent,
  };
}

describe("send on a lagging RPC", () => {
  it("never simulates below the previous receipt's block, even when the node's head lags", async () => {
    const { clients, publicClient } = laggingClients();
    await send(clients, call);
    await send(clients, call);
    expect(publicClient.simulateContract.mock.calls[1]?.[0]).toMatchObject({ blockNumber: 101n });
    expect(publicClient.estimateContractGas.mock.calls[1]?.[0]).toMatchObject({ blockNumber: 101n });
  });

  it("uses the node's head when it is ahead of the last receipt (fresh timestamps)", async () => {
    const { clients, publicClient } = laggingClients({ head: 150n });
    await send(clients, call);
    await send(clients, call);
    expect(publicClient.simulateContract.mock.calls[1]?.[0]).toMatchObject({ blockNumber: 150n });
  });

  it("sends with explicit gas (estimate + 20%) and a nonce that never goes backwards", async () => {
    const { clients, sent } = laggingClients();
    await send(clients, call);
    await send(clients, call);
    expect(sent).toEqual([
      { nonce: 7, gas: 60_000n },
      { nonce: 8, gas: 60_000n },
    ]);
  });

  it("retries while the node has not seen the pinned block yet", async () => {
    const { clients, sent } = laggingClients({ failFirstPinnedReads: 2 });
    await send(clients, call);
    await send(clients, call);
    expect(sent).toHaveLength(2);
  });
});
