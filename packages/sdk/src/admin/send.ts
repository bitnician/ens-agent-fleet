// One way to send a contract write: simulate (a revert throws a decoded error, nothing is broadcast), write, wait.
import type {
  Abi,
  Address,
  ContractFunctionArgs,
  ContractFunctionName,
  ContractFunctionReturnType,
  Hash,
  PublicClient,
  WalletClient,
} from "viem";

/** The clients every admin function takes. The wallet client's account signs and pays. */
export type AdminClients = { publicClient: PublicClient; walletClient: WalletClient };

type Mutability = "nonpayable" | "payable";

export type ContractCall<abi extends Abi, fn extends ContractFunctionName<abi, Mutability>> = {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, Mutability, fn>;
};

/**
 * Public RPCs are load-balanced and their nodes lag: one can still miss a contract deployed a moment ago, simulate a
 * call to it as a no-op and estimate 21k gas (a live revert, 2026-12-03). So every read that prepares a tx runs at a
 * block no older than this client's last receipt, retried until the node has it, and nonces only move forward.
 */
const lastBlock = new WeakMap<object, bigint>();
const nextNonce = new WeakMap<object, Map<string, number>>();

const NOT_YET = /header not found|unknown block|block not found|could not be found|cannot query|after last accepted/i;

/**
 * Runs `read` at the node's head, but never below the block of this client's last receipt (a time-dependent call such
 * as a commit-reveal must see a fresh timestamp, so it is not pinned to the old block itself). Retries while the
 * serving node has not reached that block yet.
 */
export async function pinnedRead<T>(
  publicClient: PublicClient,
  read: (blockNumber: bigint) => Promise<T>,
  { tries = 30, delayMs = 500 } = {},
): Promise<T> {
  const head = await publicClient.getBlockNumber({ cacheTime: 0 });
  const floor = lastBlock.get(publicClient) ?? 0n;
  const blockNumber = head > floor ? head : floor;
  for (let i = 1; ; i++) {
    try {
      return await read(blockNumber);
    } catch (e) {
      if (i >= tries || !NOT_YET.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

/** The account's next nonce: the node's count, but never below what this process already sent. */
export async function takeNonce(publicClient: PublicClient, address: Address): Promise<number> {
  const counted = await publicClient.getTransactionCount({ address, blockTag: "pending" });
  const known = nextNonce.get(publicClient)?.get(address.toLowerCase()) ?? 0;
  return Math.max(counted, known);
}

/** Records a mined tx: later reads pin to its block, later txs from `address` use a higher nonce. */
export function noteMined(publicClient: PublicClient, address: Address, nonce: number, blockNumber: bigint): void {
  if (blockNumber > (lastBlock.get(publicClient) ?? 0n)) lastBlock.set(publicClient, blockNumber);
  const nonces = nextNonce.get(publicClient) ?? new Map<string, number>();
  nonces.set(address.toLowerCase(), Math.max(nonce + 1, nonces.get(address.toLowerCase()) ?? 0));
  nextNonce.set(publicClient, nonces);
}

export async function send<const abi extends Abi, fn extends ContractFunctionName<abi, Mutability>>(
  { publicClient, walletClient }: AdminClients,
  call: ContractCall<abi, fn>,
): Promise<{ hash: Hash; result: ContractFunctionReturnType<abi, Mutability, fn> }> {
  const account = walletClient.account;
  if (!account) throw new Error("send: the wallet client has no account");
  const simulate = publicClient.simulateContract as (args: unknown) => Promise<{ request: unknown; result: unknown }>;
  const estimate = publicClient.estimateContractGas as (args: unknown) => Promise<bigint>;
  const { request, result } = await pinnedRead(publicClient, (blockNumber) =>
    simulate({ ...call, account, blockNumber }),
  );
  const gas = await pinnedRead(publicClient, (blockNumber) => estimate({ ...call, account, blockNumber }));
  const nonce = await takeNonce(publicClient, account.address);
  const hash = await walletClient.writeContract({
    ...(request as object),
    gas: (gas * 12n) / 10n,
    nonce,
  } as Parameters<WalletClient["writeContract"]>[0]);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  noteMined(publicClient, account.address, nonce, receipt.blockNumber);
  if (receipt.status !== "success") throw new Error(`send: tx ${hash} reverted`);
  return { hash, result: result as ContractFunctionReturnType<abi, Mutability, fn> };
}
