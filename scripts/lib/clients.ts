// Clients for the live scripts. The deployer key comes from .env (DEPLOYER_PRIVATE_KEY) and is never printed.
// `--rpc-url <anvil>` rehearses on a fork: the deployer is funded there and nothing is written to deployments/.
import { parseArgs } from "node:util";
import { getDeployments } from "@fleet/sdk";
import type { AdminClients } from "@fleet/sdk/admin";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  formatEther,
  type Hash,
  type Hex,
  http,
  type PublicClient,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const DEFAULT_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const MIN_BALANCE = parseEther("0.02");

/** Parses the script's flags plus the shared `--rpc-url`. */
export function scriptArgs<const T extends Record<string, { type: "string" | "boolean" }>>(options: T) {
  return parseArgs({ options: { ...options, "rpc-url": { type: "string" } }, strict: true }).values;
}

export async function connect(rpcOverride?: string) {
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("DEPLOYER_PRIVATE_KEY is missing or malformed in .env (value not shown)");
  }
  const account = privateKeyToAccount(key as Hex);
  const live = rpcOverride === undefined;
  const rpcUrl = rpcOverride ?? process.env.SEPOLIA_RPC ?? DEFAULT_RPC;
  const transport = http(rpcUrl);
  const publicClient = createPublicClient({ chain: sepolia, transport }) as PublicClient;
  const walletClient = createWalletClient({ account, chain: sepolia, transport });

  const chainId = await publicClient.getChainId();
  if (chainId !== sepolia.id) throw new Error(`RPC serves chain ${chainId}; these scripts only run on Sepolia`);
  if (!live) {
    const test = createTestClient({ mode: "anvil", chain: sepolia, transport });
    await test.setBalance({ address: account.address, value: parseEther("10") });
  }
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`deployer ${account.address}, ${formatEther(balance)} ETH, ${live ? "LIVE Sepolia" : `fork ${rpcUrl}`}`);
  if (balance < MIN_BALANCE) throw new Error("deployer balance is below 0.02 ETH: top up from a Sepolia faucet");

  const clients: AdminClients = { publicClient, walletClient };
  return { clients, deployments: getDeployments(sepolia.id), live };
}

export const txLink = (hash: Hash) => `https://sepolia.etherscan.io/tx/${hash}`;
