// The one public client of the dashboard: chain and addresses come from deployments/<chain>.json via @fleet/sdk.
import { type Deployments, getDeployments } from "@fleet/sdk";
import { createPublicClient, http, type PublicClient } from "viem";
import { sepolia } from "viem/chains";

const CHAINS = { [sepolia.id]: sepolia } as const;

export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? sepolia.id) as keyof typeof CHAINS;
export const chain = CHAINS[CHAIN_ID];
if (!chain) throw new Error(`dashboard: unsupported chain ${CHAIN_ID}`);

/** Public RPC; override with NEXT_PUBLIC_RPC_URL (e.g. an anvil fork for wallet tests). */
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

export const deployments: Deployments = getDeployments(CHAIN_ID);

export const publicClient = createPublicClient({ chain, transport: http(RPC_URL) }) as PublicClient;

/** The company this dashboard shows, from the deployments file's project section. */
export const companyName = (deployments.project.company as { name?: string } | undefined)?.name ?? "";

export const explorer = chain.blockExplorers.default.url;
export const txUrl = (hash: string) => `${explorer}/tx/${hash}`;
export const addressUrl = (address: string) => `${explorer}/address/${address}`;
