// Plain-language access for one account, plus the "who can write X" summaries. Pure: no reads, easy to test.
import { COMPANY_REGISTRY_ROOT, COMPANY_RESOLVER_ROOT } from "@fleet/sdk";
import type { Address } from "viem";
import {
  formatChips,
  hasRole,
  holdsAll,
  REGISTRY_ROLE_DEFS,
  RESOLVER_ROLE_DEFS,
  ROLE_OFFSETS,
  roleChips,
} from "@/lib/roles";

export type AccessAccount = {
  address: Address;
  label: string;
  /** Roles on the registry's resource 0. */
  registryRoles: bigint;
  /** Roles on the resolver's resource 0. */
  resolverRoles: bigint;
  /** Roles on each text-key resource, keyed by the record key. */
  keyRoles: Record<string, bigint>;
};

export const accountLabels = (accounts: readonly AccessAccount[]): string =>
  accounts.length ? accounts.map((account) => account.label).join(", ") : "nobody";

/** Who holds SET_TEXT on a text-key resource: the accounts that can write that record directly. */
export const writers = (accounts: readonly AccessAccount[], key: string): AccessAccount[] =>
  accounts.filter((account) => hasRole(account.keyRoles[key] ?? 0n, ROLE_OFFSETS.SET_TEXT));

export const upgraders = (accounts: readonly AccessAccount[]): AccessAccount[] =>
  accounts.filter((account) => hasRole(account.resolverRoles, ROLE_OFFSETS.UPGRADE));

export const roots = (accounts: readonly AccessAccount[]) => ({
  registry: accounts.filter((account) => holdsAll(account.registryRoles, COMPANY_REGISTRY_ROOT)),
  resolver: accounts.filter((account) => holdsAll(account.resolverRoles, COMPANY_RESOLVER_ROOT)),
});

/** The sentences a human reads for one account. */
export function accessSummary(account: AccessAccount): string[] {
  const lines: string[] = [];
  const registryRoot = holdsAll(account.registryRoles, COMPANY_REGISTRY_ROOT);
  const resolverRoot = holdsAll(account.resolverRoles, COMPANY_RESOLVER_ROOT);

  if (registryRoot) {
    lines.push("Root on the registry: can register, unregister, and change a name's resolver or subregistry.");
  } else {
    const chips = roleChips(account.registryRoles, REGISTRY_ROLE_DEFS);
    if (chips.length) lines.push(`Registry: ${formatChips(chips)}.`);
  }

  if (resolverRoot) {
    lines.push("Root on the resolver at resource 0: holds every setter role and UPGRADE, and can grant any key role.");
  } else {
    const chips = roleChips(account.resolverRoles, RESOLVER_ROLE_DEFS);
    if (chips.length) lines.push(`Resolver root: ${formatChips(chips)}.`);
  }

  const keyLines = Object.entries(account.keyRoles).flatMap(([key, roles]) => {
    const chips = roleChips(roles, RESOLVER_ROLE_DEFS);
    return chips.length ? [`On ${key}: ${formatChips(chips)}.`] : [];
  });
  lines.push(...keyLines);

  const hasKeyRoles = keyLines.length > 0;
  if (resolverRoot && !hasKeyRoles) {
    lines.push("No key roles on this resolver yet; grant one before writing a record.");
  }
  const hasAdmin = roleChips(account.resolverRoles, RESOLVER_ROLE_DEFS).some((chip) => chip.admin);
  if (!resolverRoot && hasAdmin) {
    lines.push("Admin roles can grant or revoke; they do not allow writing.");
  }
  if (!lines.length) lines.push("No roles on this name or resolver.");
  return lines;
}
