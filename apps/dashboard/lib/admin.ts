// Owner-side writes: a thin, authority-checked wrapper over @fleet/sdk/admin `send`, plus readable errors.
// Every write is simulated first (a revert throws; nothing is broadcast), then signed by the connected
// injected wallet on Sepolia. Authority is read on chain immediately before sending; never a hard-coded owner.
import {
  decodeEvmAddress,
  dnsEncode,
  encodeEvmAddress,
  permissionedResolverAbi,
  RESOLVER_ROLES,
  TEXT_KEYS,
  textKeyResource,
  userRegistryAbi,
} from "@fleet/sdk";
import type {
  Abi,
  Address,
  ContractFunctionName,
  ContractFunctionReturnType,
  Hash,
  PublicClient,
  WalletClient,
} from "viem";
import { encodeFunctionData, getAddress, zeroAddress } from "viem";
import { normalize } from "viem/ens";
import {
  type AdminClients,
  assertDistinctResolvers,
  attachSubregistry,
  createAgent,
  type ContractCall,
  pinnedRead,
  send,
  setAgentDirectory,
} from "@fleet/sdk/admin";
import { company } from "@/lib/company";
import { deployments, publicClient } from "@/lib/chain";
import { isCompanyOwner, isRegistryRoot } from "@/lib/owner";
import { getWalletClient, getWalletState, onSepolia } from "@/lib/wallet";
import { readTarget, toTarget } from "@/lib/namespace";
import { serializeDirectory } from "@/lib/directory";
import { lastLabel } from "@/lib/namespace";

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

  // Company owner: root on the company registry. Never a hard-coded address; never checks a stored label.
  const companyOwner = await isCompanyOwner(clients.publicClient, account);

  // Nested names: the child registry for this name. `or` per the safety rules. The parent ETH registry and a
  // merely-passed registry are not authority for our actions; on-chain `send` simulation is the final backstop.
  const nestedRegistry =
    opts?.registry && opts.registry !== company.registry && !isEthRegistry(opts.registry) ? opts.registry : undefined;
  const nestedRoot = nestedRegistry ? await isRegistryRoot(clients.publicClient, nestedRegistry, account) : false;

  if (!companyOwner && !nestedRoot) {
    throw new Error(`not authorized: ${account} does not hold company root or root on registry ${nestedRegistry ?? company.registry}`);
  }
}

/** The ENS ETHRegistry is the parent of <company>.eth, not authority for our name/agent actions. */
function isEthRegistry(registry: Address): boolean {
  return registry.toLowerCase() === deployments.ens.ethRegistry.toLowerCase();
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

/** Every readable field across the cause chain + nested objects, joined; plus a safe fallback. Never throws. */
function rawErrorText(e: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  collect(e, parts, seen, 0);
  const joined = parts.filter(Boolean).join("\n");
  if (joined) return joined;
  try {
    const s = JSON.stringify(e);
    return s ?? String(e);
  } catch {
    return String(e);
  }
}

const TEXT_FIELDS = [
  "name",
  "message",
  "shortMessage",
  "details",
  "reason",
  "raw",
  "data",
  "errorName",
  "code",
  "metaMessages",
] as const;

function collect(value: unknown, parts: string[], seen: Set<unknown>, depth: number): void {
  if (depth > 12 || value === null || value === undefined) return;
  if (typeof value === "string") {
    parts.push(value);
    return;
  }
  if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    parts.push(String(value));
    return;
  }
  if (typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collect(item, parts, seen, depth + 1);
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const field of TEXT_FIELDS) {
    if (field in obj) collect(obj[field], parts, seen, depth + 1);
  }
  if ("cause" in obj) collect(obj.cause, parts, seen, depth + 1);
}

// --- Set a text record -----------------------------------------------------------------------------

/** Record keys with extra validation. */
export const ENDPOINT_MCP_KEY = TEXT_KEYS.ENDPOINT_MCP;
export const SIGNER_KEY = TEXT_KEYS.SIGNER;

/**
 * Validates a text-record key/value before sending. Key must be a non-empty trimmed string. Empty value clears.
 * `agent-endpoint[mcp]` non-empty must be a valid https URL. `agent-signer` non-empty must be ERC-7930
 * (encodeEvmAddress output) with a chain reference. Pure; tested.
 */
export function validateTextRecord(key: string, value: string): void {
  if (typeof key !== "string" || key.length === 0) throw new Error("a text record key is required");
  if (key !== key.trim()) throw new Error("the record key must not have leading or trailing whitespace");
  if (key.includes("\n") || key.includes("\r")) throw new Error("the record key must not contain newlines");
  if (value === "") return; // empty string clears the record
  if (key === TEXT_KEYS.ENDPOINT_MCP && !isHttpsUrl(value)) {
    throw new Error("agent-endpoint[mcp] must be a valid https:// URL (or empty to clear)");
  }
  if (key === TEXT_KEYS.SIGNER) {
    try {
      decodeEvmAddress(value);
    } catch {
      throw new Error("agent-signer must be an ERC-7930 interoperable address (encodeEvmAddress); empty clears");
    }
  }
}

/** True for a well-formed https URL. */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Generic owner action: setText(dnsName, key, value) on `resolver`. Validates the key/value, re-checks authority
 * immediately before sending (registry = the registry holding `name`'s own entry, default company registry),
 * then RE-READS the record from chain after the receipt (pinned to a block at/after it; retried). Never optimistic.
 */
export async function setAgentText(
  clients: AdminClients,
  resolver: Address,
  name: string,
  key: string,
  value: string,
  opts?: { registry?: Address },
): Promise<{ hash: Hash; key: string; value: string; name: string; resolver: Address }> {
  validateTextRecord(key, value);
  const ensName = toTarget(normalize(name)).name;
  const registry = opts?.registry ?? company.registry;
  const { hash } = await sendAdmin(
    clients,
    { address: resolver, abi: permissionedResolverAbi, functionName: "setText", args: [dnsEncode(ensName), key, value] },
    { registry },
  );
  // The owner re-check ran before send; re-read after the receipt. `send` already pinned reads >= this block.
  const reread = await readTextPinned(clients.publicClient, ensName, key);
  return { hash, key, value: reread, name: ensName, resolver };
}

/**
 * Sets `agent-signer` to the ERC-7930 encoding of `address` (chain = the dashboard's chain). Empty address clears.
 * Finds the name's own resolver; re-checks owner; re-reads after the receipt.
 */
export async function setAgentSigner(
  clients: AdminClients,
  name: string,
  address: Address | "",
  opts?: { registry?: Address; resolver?: Address },
): Promise<{ hash: Hash; value: string; name: string; resolver: Address }> {
  const ensName = toTarget(normalize(name)).name;
  const own = await resolveOwn(clients, ensName);
  const resolver = opts?.resolver ?? own.resolver;
  let value = "";
  if (address !== "") {
    const chainId = await clients.publicClient.getChainId();
    value = encodeEvmAddress(chainId, getAddress(address));
  }
  const result = await setAgentText(clients, resolver, ensName, TEXT_KEYS.SIGNER, value, {
    registry: opts?.registry ?? own.registry,
  });
  return { hash: result.hash, value: result.value, name: result.name, resolver: result.resolver };
}

/** Re-read a text record at a fresh block no older than `send`'s last mined tx; retried while a node lags. */
async function readTextPinned(clientPub: typeof publicClient, name: string, key: string): Promise<string> {
  const value = await pinnedRead(clientPub, (blockNumber) => clientPub.getEnsText({ name, key, blockNumber }));
  return value ?? "";
}

/** The name's own resolver + registry from its registry entry (not an inherited resolver). */
async function resolveOwn(clients: AdminClients, name: string): Promise<{ resolver: Address; registry: Address }> {
  const entry = await readTarget(clients.publicClient, toTarget(name));
  if (entry.resolver === zeroAddress) throw new Error(`${name} has no resolver of its own`);
  return { resolver: entry.resolver, registry: entry.registry };
}

// --- Rotate an agent endpoint key -------------------------------------------------------------------

/**
 * One `multicall` on the agent's resolver, atomically: revoke `oldKey`'s SET_TEXT on `agent-endpoint[mcp]`
 * (resource textKeyResource(ENDPOINT_MCP)) and grant `newKey` SET_TEXT on that key via
 * grantSetterRoles(setText("0x","agent-endpoint[mcp]",""), newKey). Re-checks owner immediately before sending.
 * The caller re-reads the permission matrix afterward; nothing is optimistic. `grantRoles` is never used.
 */
export async function rotateEndpointKey(
  clients: AdminClients,
  opts: { resolver: Address; oldKey: Address; newKey: Address; registry?: Address },
): Promise<{ hash: Hash; resolver: Address; oldKey: Address; newKey: Address; key: string }> {
  const oldKey = getAddress(opts.oldKey);
  const newKey = getAddress(opts.newKey);
  if (oldKey === newKey) throw new Error("old and new endpoint keys are the same address");
  const registry = opts.registry ?? company.registry;
  const key = TEXT_KEYS.ENDPOINT_MCP;
  const endpointResource = textKeyResource(key);

  const revoke = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "revokeRoles",
    args: [endpointResource, RESOLVER_ROLES.SET_TEXT, oldKey],
  });
  const setter = encodeFunctionData({ abi: permissionedResolverAbi, functionName: "setText", args: ["0x", key, ""] });
  const grant = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "grantSetterRoles",
    args: [setter, newKey],
  });

  const { hash } = await sendAdmin(
    clients,
    { address: opts.resolver, abi: permissionedResolverAbi, functionName: "multicall", args: [[revoke, grant]] },
    { registry },
  );
  return { hash, resolver: opts.resolver, oldKey, newKey, key };
}

// --- Agent directory -------------------------------------------------------------------------------

/**
 * Replaces `agent-directory` on `resolver` (the company name's own resolver) with `labels`, in one tx, via
 * @fleet/sdk/admin `setAgentDirectory`. Validated (normalized, no dups, no trailing comma); re-checks owner;
 * re-reads the value after the receipt.
 */
export async function updateAgentDirectory(
  clients: AdminClients,
  opts: { resolver: Address; companyName: string; labels: readonly string[]; registry?: Address },
): Promise<{ hash: Hash; labels: string[]; value: string }> {
  const value = serializeDirectory(opts.labels); // throws on bad label / dup
  const labels = value === "" ? [] : value.split(",");
  const registry = opts.registry ?? company.registry;
  await assertAdminAuthority(clients, { registry });
  const { hash } = await setAgentDirectory(clients, { resolver: opts.resolver, companyName: opts.companyName, agents: labels });
  // re-read after receipt
  const reread = await pinnedRead(clients.publicClient, (blockNumber) =>
    clients.publicClient.getEnsText({ name: opts.companyName, key: TEXT_KEYS.DIRECTORY, blockNumber }),
  );
  return { hash, labels, value: reread ?? "" };
}

// --- Create an agent -------------------------------------------------------------------------------

/** Single normalized label (no dot, no comma, ENSIP-15). */
export function isSingleNormalizedLabel(label: string): boolean {
  if (!label || label.includes(".") || label.includes(",")) return false;
  try {
    return normalize(label) === label;
  } catch {
    return false;
  }
}

/**
 * Pre-check label availability in `registry`: the label must be a single normalized segment not already taken
 * (no resolver/subregistry set on it). On-chain read; `createAgent` re-checks + simulates before any deploy.
 */
export async function checkLabelAvailable(
  clientPub: PublicClient,
  registry: Address,
  label: string,
): Promise<{ available: boolean; reason?: string }> {
  if (!isSingleNormalizedLabel(label)) return { available: false, reason: `"${label}" is not a normalized single label` };
  const [resolver, subregistry] = await Promise.all([
    clientPub.readContract({ address: registry, abi: userRegistryAbi, functionName: "getResolver", args: [label] }),
    clientPub.readContract({ address: registry, abi: userRegistryAbi, functionName: "getSubregistry", args: [label] }),
  ]);
  if (resolver !== zeroAddress || subregistry !== zeroAddress) return { available: false, reason: `"${label}" is already taken` };
  return { available: true };
}

/**
 * Re-run @fleet/sdk/admin `assertDistinctResolvers` across the company + every agent in `agent-directory`
 * (nested included): no name shares a resolver, every name has its own. Returns names checked.
 */
export async function recheckDistinctResolvers(clients: AdminClients, extraNames: readonly string[] = []): Promise<{ names: string[] }> {
  const base = await listCompanyNames(clients.publicClient);
  const names = [...base, ...extraNames.filter((n) => !base.includes(n))];
  const entries = await Promise.all(
    names.map(async (name) => {
      const entry = await readTarget(clients.publicClient, toTarget(name));
      return { name, registry: entry.registry };
    }),
  );
  await assertDistinctResolvers(clients.publicClient, entries.filter((e) => e.name.length > 0));
  return { names };
}

/** Company name + every directory label expanded to a full name. */
async function listCompanyNames(clientPub: typeof publicClient): Promise<string[]> {
  const raw = await pinnedRead(clientPub, (blockNumber) =>
    clientPub.getEnsText({ name: company.name, key: TEXT_KEYS.DIRECTORY, blockNumber }),
  );
  const labels = (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [company.name, ...labels.map((l) => `${l}.${company.name}`)];
}

// --- Create a nested agent -------------------------------------------------------------------------

/**
 * `attachSubregistry(clients, { deployments, parentRegistry, label })` then `createAgent` with registry = child
 * registry, companyName = parent name, label = nested label. `label` = nested agent label; `parentName` = parent
 * agent name. Company must hold root on the parent registry AND on the fresh child registry (re-checked).
 * Re-checks `assertDistinctResolvers`. Returns child registry + nested name + directory label `child.<parent>`.
 * (Caller adds the label to agent-directory as a separate step.) NOT `grantRoles`.
 */
export async function createNestedAgent(
  clients: AdminClients,
  opts: { parentName: string; label: string; context: string; identity: Address; endpointKey: Address },
): Promise<{ name: string; resolver: Address; childRegistry: Address; directoryLabel: string; hashes: Record<string, Hash> }> {
  const parentName = normalize(opts.parentName);
  const nestedLabel = opts.label;
  if (!isSingleNormalizedLabel(nestedLabel)) throw new Error(`"${nestedLabel}" is not a normalized single label`);
  const parentTarget = toTarget(parentName);
  if (parentTarget.kind !== "agent") throw new Error("a nested agent must attach to a parent agent");
  const parentEntry = await readTarget(clients.publicClient, parentTarget);
  const parentRegistry = parentEntry.registry;
  const parentLabel = lastLabel(parentTarget.label);

  // Authority on the parent registry before attaching a subregistry.
  await assertAdminAuthority(clients, { registry: parentRegistry });

  const attached = await attachSubregistry(clients, { deployments, parentRegistry, label: parentLabel });
  const childRegistry = attached.registry;

  // Authority on the fresh child registry before creating the nested agent there.
  await assertAdminAuthority(clients, { registry: childRegistry });

  const created = await createAgent(clients, {
    deployments,
    registry: childRegistry,
    companyName: parentName,
    label: nestedLabel,
    context: opts.context,
    identity: opts.identity,
    endpointKey: opts.endpointKey,
  });

  // Re-check label availability already happened in createAgent; re-run one-resolver-per-name invariant.
  await recheckDistinctResolvers(clients, [created.name]);

  return {
    name: created.name,
    resolver: created.resolver,
    childRegistry,
    directoryLabel: `${nestedLabel}.${parentTarget.label}`,
    hashes: { ...attached.hashes, ...created.hashes },
  };
}

// --- Grant / revoke a record role (SET_TEXT on a text key only) -------------------------------------

/**
 * Grant `account` SET_TEXT on a text-key resource via grantSetterRoles(setText("0x", key, ""), account).
 * NEVER grants root, admin, UPGRADE, SET_RESOLVER, or SET_SUBREGISTRY. `grantRoles` is never used.
 * Key must be non-empty; account must be an address; re-checks owner; caller re-reads the matrix.
 */
export async function grantRecordRole(
  clients: AdminClients,
  opts: { resolver: Address; key: string; account: Address; registry?: Address },
): Promise<{ hash: Hash; key: string; account: Address }> {
  const key = assertTextKey(opts.key);
  const account = getAddress(opts.account);
  const setter = encodeFunctionData({ abi: permissionedResolverAbi, functionName: "setText", args: ["0x", key, ""] });
  const { hash } = await sendAdmin(
    clients,
    { address: opts.resolver, abi: permissionedResolverAbi, functionName: "grantSetterRoles", args: [setter, account] },
    { registry: opts.registry ?? company.registry },
  );
  return { hash, key, account };
}

/**
 * Revoke `account`'s SET_TEXT on a text-key resource via revokeRoles(textKeyResource(key), SET_TEXT, account).
 * Re-checks owner; caller re-reads the matrix.
 */
export async function revokeRecordRole(
  clients: AdminClients,
  opts: { resolver: Address; key: string; account: Address; registry?: Address },
): Promise<{ hash: Hash; key: string; account: Address }> {
  const key = assertTextKey(opts.key);
  const account = getAddress(opts.account);
  const { hash } = await sendAdmin(
    clients,
    { address: opts.resolver, abi: permissionedResolverAbi, functionName: "revokeRoles", args: [textKeyResource(key), RESOLVER_ROLES.SET_TEXT, account] },
    { registry: opts.registry ?? company.registry },
  );
  return { hash, key, account };
}

/** The grant editor only ever touches a text key; key must be non-empty. */
function assertTextKey(key: string): string {
  if (typeof key !== "string" || key.length === 0) throw new Error("a record key is required");
  if (key !== key.trim()) throw new Error("the record key must not have leading or trailing whitespace");
  return key;
}
