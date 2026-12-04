// Owner-side writes: a thin, authority-checked wrapper over @fleet/sdk/admin `send`, plus readable errors.
// Every write is simulated first (a revert throws; nothing is broadcast), then signed by the connected
// injected wallet on Sepolia. Authority is read on chain immediately before sending; never a hard-coded owner.
import type {
  Abi,
  Address,
  ContractFunctionName,
  ContractFunctionReturnType,
  Hash,
  WalletClient,
} from "viem";
import {
  type AdminClients,
  type ContractCall,
  send,
} from "@fleet/sdk/admin";
import { company } from "@/lib/company";
import { publicClient } from "@/lib/chain";
import { isRegistryRoot } from "@/lib/owner";
import { getWalletClient, getWalletState, onSepolia } from "@/lib/wallet";

export type { AdminClients };

/** Enhanced Access Control revert selectors, shared by registries and resolvers. */
export const EAC_UNAUTHORIZED_ACCOUNT_ROLES = "0x4b27a133";
export const EAC_CANNOT_GRANT_ROLES = "0xd1a3b355";
/** EIP-1193 user rejection. */
export const USER_REJECTED = 4001;

/** Events emitted as a send progresses, for status display. */
export type SendEvents = {
  /** The wallet is about to be asked to sign. */
  onSigning?: () => void;
  /** A transaction was broadcast; the receipt has not been awaited yet. */
  onSent?: (hash: Hash) => void;
};

/**
 * Clients for sending: the shared public client plus the connected injected wallet. Refuses unless the wallet is
 * connected AND on Sepolia. Authority (owner root on `registry`, default the company registry) is re-checked
 * on chain by `assertAdminAuthority` immediately before every send; this constructor does not replace that.
 */
export function adminClients(opts?: { events?: SendEvents }): AdminClients {
  const walletClient = getWalletClient(); // throws if no provider / not connected
  if (!onSepolia(getWalletState())) throw new Error("not on Sepolia: switch the wallet to Sepolia before sending");
  return {
    publicClient,
    walletClient: opts?.events ? instrumentWalletClient(walletClient, opts.events) : walletClient,
  };
}

/**
 * Re-check, immediately before sending, that the wallet is connected, on Sepolia, and currently holds root
 * (COMPANY_REGISTRY_ROOT) on `registry` — the company registry, or a child registry for nested names. On-chain
 * read; never compares to a stored address.
 */
export async function assertAdminAuthority(clients: AdminClients, opts?: { registry?: Address }): Promise<void> {
  const account = clients.walletClient.account?.address;
  if (!account) throw new Error("no wallet account is connected");
  if (!onSepolia(getWalletState())) throw new Error("not on Sepolia: switch the wallet to Sepolia before sending");
  const registry = opts?.registry ?? company.registry;
  const ok = await isRegistryRoot(clients.publicClient, registry, account);
  if (!ok) throw new Error(`not authorized: ${account} does not hold root on registry ${registry}`);
}

/** Thin wrapper over `send`, with the authority re-check immediately before sending. Nothing is signed silently. */
export async function sendAdmin<const abi extends Abi, fn extends ContractFunctionName<abi, Mutability>>(
  clients: AdminClients,
  call: ContractCall<abi, fn>,
  opts?: { registry?: Address },
): Promise<{ hash: Hash; result: ContractFunctionReturnType<abi, Mutability, fn> }> {
  await assertAdminAuthority(clients, { registry: opts?.registry });
  return send(clients, call);
}

type Mutability = "nonpayable" | "payable";

/** A readable error plus the untouched raw error (shown behind a details toggle). */
export type HumanError = { message: string; raw: string };

/**
 * Maps known reverts and wallet errors to plain language:
 * EACUnauthorizedAccountRoles (0x4b27a133), EACCannotGrantRoles (0xd1a3b355), wallet rejection (4001).
 * The raw error is preserved for a details flag; nothing is swallowed.
 */
export function humanError(e: unknown): HumanError {
  const raw = rawErrorText(e);
  const haystack = raw.toLowerCase();

  if (isUserRejection(e, haystack)) {
    return { message: "You rejected the request in your wallet. Nothing was sent.", raw };
  }
  if (haystack.includes(EAC_UNAUTHORIZED_ACCOUNT_ROLES) || haystack.includes("eacunauthorizedaccountroles")) {
    return {
      message:
        "Not authorized on chain: this wallet does not hold the required role on that resource " +
        "(EACUnauthorizedAccountRoles). An admin role can grant roles but cannot write until it grants itself.",
      raw,
    };
  }
  if (haystack.includes(EAC_CANNOT_GRANT_ROLES) || haystack.includes("eaccannotgrantroles")) {
    return {
      message:
        "Cannot grant that role (EACCannotGrantRoles): the sender lacks the admin role for it, " +
        "or the role already has the maximum of 15 holders on that resource.",
      raw,
    };
  }
  // A revert before broadcast (simulation) means nothing was sent.
  const message = firstLine(e);
  return { message: message || "The transaction failed.", raw };
}

/** Wraps a wallet client's `writeContract` to emit signing/sent events; everything else passes through. */
export function instrumentWalletClient(walletClient: WalletClient, events: SendEvents): WalletClient {
  const instrumented = Object.create(walletClient) as WalletClient;
  const underlying = walletClient.writeContract;
  instrumented.writeContract = (async (args: Parameters<WalletClient["writeContract"]>[0]) => {
    events.onSigning?.();
    const hash = await underlying(args);
    events.onSent?.(hash);
    return hash;
  }) as WalletClient["writeContract"];
  return instrumented;
}

/** A concise first line for the summary message. */
function firstLine(e: unknown): string {
  if (e instanceof Error) return e.message.split("\n")[0] ?? "";
  const text = rawErrorText(e);
  return text.split("\n")[0] ?? "";
}

/** EIP-1193 4001 and viem's UserRejectedRequestError, anywhere in the cause chain. */
function isUserRejection(e: unknown, haystack: string): boolean {
  if (hasCode(e, USER_REJECTED)) return true;
  return (
    haystack.includes("user rejected") ||
    haystack.includes("userrejectedrequest") ||
    haystack.includes("user denied") ||
    haystack.includes("rejected the request")
  );
}

function hasCode(e: unknown, code: number): boolean {
  let current: unknown = e;
  for (let depth = 0; depth < 12 && current; depth++) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const c = (current as { code?: unknown }).code;
      if (c === code || c === String(code)) return true;
    }
    current = (current as { cause?: unknown } | null)?.cause;
  }
  return false;
}

/** Every readable field across the cause chain, joined; plus a JSON fallback. Never throws. */
function rawErrorText(e: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = e;
  for (let depth = 0; depth < 12 && current; depth++) {
    if (seen.has(current)) break;
    seen.add(current);
    if (typeof current === "string") {
      parts.push(current);
    } else if (current instanceof Error) {
      parts.push(current.name, current.message);
      const extra = current as unknown as Record<string, unknown>;
      pushFields(parts, extra);
    } else if (typeof current === "object") {
      pushFields(parts, current as Record<string, unknown>);
    }
    current = (current as { cause?: unknown } | null)?.cause;
  }
  const joined = parts.filter(Boolean).join("\n");
  if (joined) return joined;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

const TEXT_FIELDS = ["shortMessage", "details", "raw", "data", "reason", "code", "name", "message"] as const;

function pushFields(parts: string[], obj: Record<string, unknown>): void {
  for (const field of TEXT_FIELDS) {
    const value = obj[field];
    if (typeof value === "string" || typeof value === "number") parts.push(String(value));
    else if (value && typeof value === "object") {
      try {
        parts.push(JSON.stringify(value));
      } catch {
        /* ignore */
      }
    }
  }
  const meta = obj.metaMessages;
  if (Array.isArray(meta)) parts.push(meta.filter((m): m is string => typeof m === "string").join("\n"));
}
