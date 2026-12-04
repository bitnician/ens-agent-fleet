// Helpers for acting as an agent key live: top up its gas, and put a forbidden write on record as a reverted tx.
import { type AdminClients, noteMined, pinnedRead, takeNonce } from "@fleet/sdk/admin";
import { BaseError, ContractFunctionRevertedError, formatEther, type Hash, parseEther } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import type { Write } from "./proofs.js";

/** Sends the key 0.01 ETH from the deployer when it holds less than 0.005 ETH. */
export async function fundKey(clients: AdminClients, key: PrivateKeyAccount, txLink: (hash: Hash) => string) {
  const balance = await clients.publicClient.getBalance({ address: key.address });
  if (balance >= parseEther("0.005")) return;
  const { account, chain } = clients.walletClient;
  if (!account) throw new Error("deployer wallet has no account");
  const hash = await clients.walletClient.sendTransaction({
    account,
    chain,
    to: key.address,
    value: parseEther("0.01"),
  });
  await clients.publicClient.waitForTransactionReceipt({ hash });
  console.log(`funded ${key.address} with 0.01 ETH (had ${formatEther(balance)})\n  ${txLink(hash)}`);
}

/**
 * Simulates `call` as `key` (it must revert with one of `errors`), then sends it with fixed gas and checks the receipt
 * reverted, so the refused write is on chain. Returns the reverted tx hash.
 */
export async function sendForbidden(
  c: AdminClients,
  key: PrivateKeyAccount,
  what: string,
  call: Write,
  txLink: (hash: Hash) => string,
  errors = ["EACUnauthorizedAccountRoles"],
): Promise<Hash> {
  const reason = await pinnedRead(c.publicClient, (blockNumber) =>
    c.publicClient.simulateContract({ ...call, account: key, blockNumber }),
  ).then(
    () => undefined,
    (e: unknown) => {
      const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : undefined;
      return revert instanceof ContractFunctionRevertedError ? (revert.data?.errorName ?? revert.signature) : String(e);
    },
  );
  if (!reason) throw new Error(`FAIL: ${what} would succeed`);
  if (!errors.includes(reason)) throw new Error(`FAIL: ${what} reverted for another reason: ${reason}`);
  const nonce = await takeNonce(c.publicClient, key.address);
  const hash = await c.walletClient.writeContract({
    ...call,
    account: key,
    chain: c.walletClient.chain,
    gas: 300_000n,
    nonce,
  } as never);
  const { status, blockNumber } = await c.publicClient.waitForTransactionReceipt({ hash });
  noteMined(c.publicClient, key.address, nonce, blockNumber);
  if (status !== "reverted") throw new Error(`FAIL: ${what} did not revert on chain`);
  console.log(`reverted as expected: ${what}\n  ${reason}\n  ${txLink(hash)}`);
  return hash;
}
