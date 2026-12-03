// Clients for the live scripts. The deployer key comes from .env (DEPLOYER_PRIVATE_KEY) and is never printed.
// `--rpc-url <anvil>` rehearses on a fork: the deployer is funded there and nothing is written to deployments/.
import { parseArgs } from "node:util";
import { getDeployments } from "@fleet/sdk";
import { type AdminClients, waitForChainTime } from "@fleet/sdk/admin";
import {
  type Account,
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
import { forkFileFor, useForkFile } from "./project.js";

const DEFAULT_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const MIN_BALANCE = parseEther("0.02");

/** Parses the script's flags plus the shared `--rpc-url`. */
export function scriptArgs<const T extends Record<string, { type: "string" | "boolean" }>>(options: T) {
  return parseArgs({ options: { ...options, "rpc-url": { type: "string" } }, strict: true }).values;
}

/** Live mode must reach a real Sepolia node: an anvil fork would get its addresses written to deployments/. */
export async function assertNotAnvil(client: Pick<PublicClient, "request">): Promise<void> {
  let version: string;
  try {
    version = await client.request({ method: "web3_clientVersion" });
  } catch {
    return; // Some providers do not answer it; anvil always does.
  }
  if (/anvil/i.test(version)) {
    throw new Error(`the live RPC is an anvil node (${version}): pass it as --rpc-url to rehearse on a fork`);
  }
}

/** The block an anvil fork started from. Rehearsals need anvil: its project copy is keyed by this block. */
export async function forkBlock(client: Pick<PublicClient, "request">): Promise<bigint> {
  let info: { forkConfig?: { forkBlockNumber?: number | string } };
  try {
    info = (await client.request({ method: "anvil_nodeInfo" } as never)) as typeof info;
  } catch {
    throw new Error("--rpc-url must be an anvil fork (anvil_nodeInfo failed)");
  }
  const block = info.forkConfig?.forkBlockNumber;
  if (block === undefined) throw new Error("--rpc-url is anvil but not a fork: start it with --fork-url");
  return BigInt(block);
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
  if (live) await assertNotAnvil(publicClient);
  else useForkFile(forkFileFor(rpcUrl, await forkBlock(publicClient)));
  const test = live ? undefined : createTestClient({ mode: "anvil", chain: sepolia, transport });
  await test?.setBalance({ address: account.address, value: parseEther("10") });
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`deployer ${account.address}, ${formatEther(balance)} ETH, ${live ? "LIVE Sepolia" : `fork ${rpcUrl}`}`);
  if (balance < MIN_BALANCE) throw new Error("deployer balance is below 0.02 ETH: top up from a Sepolia faucet");

  /** Live: waits for real blocks. Fork: anvil mines only on demand, so warp time and mine one block. */
  async function waitForCommitment(minAge: bigint) {
    console.log(`waiting ${minAge + 1n} s of chain time for the commitment`);
    if (!test) return waitForChainTime(publicClient, minAge + 1n);
    await test.increaseTime({ seconds: Number(minAge) + 1 });
    await test.mine({ blocks: 1 });
  }

  const clients: AdminClients = { publicClient, walletClient };
  /** Etherscan link on live runs; fork hashes exist only on the fork. */
  const txLink = (hash: Hash) => (live ? `https://sepolia.etherscan.io/tx/${hash}` : `${hash} (fork)`);
  /** Clients acting as another key (e.g. an agent's endpoint key) on the same RPC. */
  const clientsFor = (other: Account): AdminClients => ({
    publicClient,
    walletClient: createWalletClient({ account: other, chain: sepolia, transport }),
  });
  return { clients, deployments: getDeployments(sepolia.id), live, waitForCommitment, txLink, clientsFor };
}
