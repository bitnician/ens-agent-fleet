// The permission matrix for one name: every role counter read in a single multicall, pinned to one block.
import { permissionedResolverAbi, textKeyResource, userRegistryAbi } from "@fleet/sdk";
import { type Address, type PublicClient, zeroAddress } from "viem";
import type { AccessAccount } from "@/lib/access";
import type { RegistryEntry } from "@/lib/namespace";

export type MatrixAccount = { address: Address; label: string };

export type PermissionMatrix = {
  /** The block every counter was read at, so the whole matrix is consistent. */
  blockNumber: bigint;
  accounts: AccessAccount[];
};

type Slot =
  | { account: Address; kind: "registry" }
  | { account: Address; kind: "resolver" }
  | { account: Address; kind: "key"; key: string };

type RoleCall = {
  address: Address;
  abi: typeof userRegistryAbi | typeof permissionedResolverAbi;
  functionName: "roles";
  args: readonly [bigint, Address];
};

/**
 * Reads registry root roles, resolver root roles and the roles on every record-key resource for each account. One
 * multicall at one pinned block; a resolver at the zero address has no resolver roles.
 */
export async function readMatrix(
  publicClient: PublicClient,
  entry: RegistryEntry,
  accounts: readonly MatrixAccount[],
  keys: readonly string[],
): Promise<PermissionMatrix> {
  const blockNumber = await publicClient.getBlockNumber();
  const uniqueKeys = [...new Set(keys)];
  const hasResolver = entry.resolver !== zeroAddress;

  const calls: RoleCall[] = [];
  const slots: Slot[] = [];

  for (const account of accounts) {
    calls.push({
      address: entry.registry,
      abi: userRegistryAbi,
      functionName: "roles",
      args: [0n, account.address],
    });
    slots.push({ account: account.address, kind: "registry" });
  }

  if (hasResolver) {
    for (const account of accounts) {
      calls.push({
        address: entry.resolver,
        abi: permissionedResolverAbi,
        functionName: "roles",
        args: [0n, account.address],
      });
      slots.push({ account: account.address, kind: "resolver" });
    }
    for (const key of uniqueKeys) {
      const resource = textKeyResource(key);
      for (const account of accounts) {
        calls.push({
          address: entry.resolver,
          abi: permissionedResolverAbi,
          functionName: "roles",
          args: [resource, account.address],
        });
        slots.push({ account: account.address, kind: "key", key });
      }
    }
  }

  const results = calls.length
    ? await publicClient.multicall({ contracts: calls, allowFailure: false, blockNumber })
    : [];

  const byAccount = new Map<Address, AccessAccount>(
    accounts.map((account) => [
      account.address,
      { address: account.address, label: account.label, registryRoles: 0n, resolverRoles: 0n, keyRoles: {} },
    ]),
  );

  results.forEach((value, index) => {
    const slot = slots[index];
    const account = slot ? byAccount.get(slot.account) : undefined;
    if (!slot || !account) return;
    const roles = typeof value === "bigint" ? value : 0n;
    if (slot.kind === "registry") account.registryRoles = roles;
    else if (slot.kind === "resolver") account.resolverRoles = roles;
    else account.keyRoles[slot.key] = roles;
  });

  return { blockNumber, accounts: accounts.map((account) => byAccount.get(account.address) as AccessAccount) };
}
