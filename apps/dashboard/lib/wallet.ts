// The injected wallet, without a wallet library: one EIP-1193 provider, viem's custom transport, React state.
"use client";

import { useSyncExternalStore } from "react";
import { type Address, createWalletClient, custom, getAddress, toHex } from "viem";
import { chain } from "@/lib/chain";

/** The EIP-1193 methods and events the dashboard uses. */
type ProviderEvent = "accountsChanged" | "chainChanged" | "disconnect";

export type InjectedProvider = {
  request: (args: { method: string; params?: unknown[] | object }) => Promise<unknown>;
  on?: (event: ProviderEvent, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: ProviderEvent, listener: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

export type WalletState =
  | { status: "detecting" }
  | { status: "no-provider" }
  | { status: "disconnected" }
  | { status: "connecting" }
  | { status: "connected"; address: Address; chainId: number }
  | { status: "error"; message: string };

/** What the server and the first client render show: no wallet work before hydration. */
const SERVER_STATE: WalletState = { status: "detecting" };

let state: WalletState = SERVER_STATE;
const listeners = new Set<() => void>();
let started = false;
let attached = false;

function emit(next: WalletState): void {
  state = next;
  for (const listener of listeners) listener();
}

function provider(): InjectedProvider | undefined {
  return typeof window === "undefined" ? undefined : window.ethereum;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!started) void start();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): WalletState => state;
const getServerSnapshot = (): WalletState => SERVER_STATE;

async function start(): Promise<void> {
  started = true;
  const injected = provider();
  if (!injected) {
    emit({ status: "no-provider" });
    return;
  }
  attach(injected);
  await refresh(injected);
}

/** Reads the already-authorized accounts and the current chain without prompting the user. */
async function refresh(injected: InjectedProvider): Promise<void> {
  try {
    const [accounts, chainId] = await Promise.all([
      injected.request({ method: "eth_accounts" }),
      injected.request({ method: "eth_chainId" }),
    ]);
    const first = firstAccount(accounts);
    if (!first) {
      emit({ status: "disconnected" });
      return;
    }
    emit({ status: "connected", address: getAddress(first), chainId: parseChainId(chainId) });
  } catch (error) {
    emit({ status: "error", message: walletError(error) });
  }
}

function attach(injected: InjectedProvider): void {
  if (attached || !injected.on) return;
  attached = true;
  const update = () => void refresh(injected);
  injected.on("accountsChanged", update);
  injected.on("chainChanged", update);
  injected.on("disconnect", update);
}

/** Asks the wallet for an account; the only call that can open the wallet UI. */
export async function connect(): Promise<void> {
  const injected = provider();
  if (!injected) {
    emit({ status: "no-provider" });
    return;
  }
  attach(injected);
  emit({ status: "connecting" });
  try {
    const first = firstAccount(await injected.request({ method: "eth_requestAccounts" }));
    if (!first) {
      emit({ status: "disconnected" });
      return;
    }
    const chainId = parseChainId(await injected.request({ method: "eth_chainId" }));
    emit({ status: "connected", address: getAddress(first), chainId });
  } catch (error) {
    emit({ status: "error", message: walletError(error) });
  }
}

/** Switches the wallet to this app's chain, adding it first if the wallet does not know it (EIP-3085). */
export async function switchToSepolia(): Promise<void> {
  const injected = provider();
  if (!injected) {
    emit({ status: "no-provider" });
    return;
  }
  const params = [{ chainId: toHex(chain.id) }];
  try {
    await injected.request({ method: "wallet_switchEthereumChain", params });
  } catch (error) {
    if (rpcCode(error) !== 4902) {
      emit({ status: "error", message: walletError(error) });
      return;
    }
    await injected.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: toHex(chain.id),
          chainName: chain.name,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: [...chain.rpcUrls.default.http],
          blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : [],
        },
      ],
    });
    await injected.request({ method: "wallet_switchEthereumChain", params });
  }
  await refresh(injected);
}

/** EIP-1193 has no revoke call: this forgets the connection in this tab; revoke the site in the wallet to undo it. */
export function disconnect(): void {
  emit({ status: "disconnected" });
}

/** Current wallet state, for non-React callers (e.g. the transaction runner's re-checks). */
export function getWalletState(): WalletState {
  return state;
}

/** A wallet client for the connected account, for the Phase B transaction runner. */
export function getWalletClient() {
  const injected = provider();
  if (!injected) throw new Error("wallet: no injected provider");
  if (state.status !== "connected") throw new Error("wallet: connect a wallet first");
  return createWalletClient({ account: state.address, chain, transport: custom(injected) });
}

export const onSepolia = (wallet: WalletState): boolean => wallet.status === "connected" && wallet.chainId === chain.id;

export function useWallet(): WalletState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function firstAccount(accounts: unknown): string | undefined {
  if (!Array.isArray(accounts)) return undefined;
  return accounts.find((account): account is string => typeof account === "string" && account.length > 0);
}

function parseChainId(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 16);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new Error("wallet: the provider did not return a chain id");
}

function rpcCode(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "number") return code;
  }
  return undefined;
}

/** A short, human message for the wallet errors users actually hit. */
export function walletError(error: unknown): string {
  const code = rpcCode(error);
  if (code === 4001) return "You rejected the request in your wallet.";
  if (code === -32002) return "A wallet request is already pending. Open your wallet.";
  if (code === 4902) return "Sepolia is not in your wallet. Add it and try again.";
  const message = errorMessage(error);
  return message.split("\n")[0] || "The wallet request failed.";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}
