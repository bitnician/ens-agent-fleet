// ENSv2 EnhancedAccessControl packs a 4-bit counter per role per resource. A role constant like `1n << 4n` is
// the value 1 in the counter at offset 4, not a single bit: decode with (roles >> offset) & 0xf. The admin of a
// role sits at offset + 128. This file names the offsets; the SDK's role bitmaps stay the source for grants.
import { COMPANY_REGISTRY_ROOT, COMPANY_RESOLVER_ROOT } from "@fleet/sdk";

export const ROLE_OFFSETS = {
  // RegistryRolesLib (on a UserRegistry, root resource 0)
  REGISTRAR: 0,
  SET_PARENT: 8,
  UNREGISTER: 12,
  RENEW: 16,
  SET_SUBREGISTRY: 20,
  SET_RESOLVER: 24,
  // PermissionedResolverLib (root resource 0, and one resource per text key)
  SET_ADDRESS: 0,
  SET_TEXT: 4,
  SET_CONTENTHASH: 8,
  SET_ABI: 12,
  SET_INTERFACE: 16,
  SET_NAME: 20,
  SET_DATA: 24,
  SET_LINK: 28,
  CAN_NAME: 120,
  UPGRADE: 124,
} as const;

export type RoleDef = { name: string; offset: number; hint: string };

export const REGISTRY_ROLE_DEFS: readonly RoleDef[] = [
  { name: "REGISTRAR", offset: ROLE_OFFSETS.REGISTRAR, hint: "register names" },
  { name: "SET_PARENT", offset: ROLE_OFFSETS.SET_PARENT, hint: "set the registry parent" },
  { name: "UNREGISTER", offset: ROLE_OFFSETS.UNREGISTER, hint: "unregister names" },
  { name: "RENEW", offset: ROLE_OFFSETS.RENEW, hint: "renew names" },
  { name: "SET_SUBREGISTRY", offset: ROLE_OFFSETS.SET_SUBREGISTRY, hint: "change a name's subregistry" },
  { name: "SET_RESOLVER", offset: ROLE_OFFSETS.SET_RESOLVER, hint: "change a name's resolver" },
];

export const RESOLVER_ROLE_DEFS: readonly RoleDef[] = [
  { name: "SET_ADDRESS", offset: ROLE_OFFSETS.SET_ADDRESS, hint: "write addresses" },
  { name: "SET_TEXT", offset: ROLE_OFFSETS.SET_TEXT, hint: "write text records" },
  { name: "SET_CONTENTHASH", offset: ROLE_OFFSETS.SET_CONTENTHASH, hint: "write content hashes" },
  { name: "SET_ABI", offset: ROLE_OFFSETS.SET_ABI, hint: "write ABIs" },
  { name: "SET_INTERFACE", offset: ROLE_OFFSETS.SET_INTERFACE, hint: "write interfaces" },
  { name: "SET_NAME", offset: ROLE_OFFSETS.SET_NAME, hint: "write the primary name" },
  { name: "SET_DATA", offset: ROLE_OFFSETS.SET_DATA, hint: "write arbitrary data" },
  { name: "SET_LINK", offset: ROLE_OFFSETS.SET_LINK, hint: "write links" },
  { name: "CAN_NAME", offset: ROLE_OFFSETS.CAN_NAME, hint: "name other records" },
  { name: "UPGRADE", offset: ROLE_OFFSETS.UPGRADE, hint: "upgrade the resolver" },
];

export type DecodedRole = RoleDef & { count: number; adminCount: number };
export type RoleChip = { name: string; admin: boolean; count: number; hint: string };

/** Every role in `defs`, with its holder count and its admin count (offset + 128). */
export function decodeRoles(roles: bigint, defs: readonly RoleDef[]): DecodedRole[] {
  return defs.map((def) => ({
    ...def,
    count: Number((roles >> BigInt(def.offset)) & 0xfn),
    adminCount: Number((roles >> BigInt(def.offset + 128)) & 0xfn),
  }));
}

/** Non-zero counters as flat chips: one for the role, one for its admin. */
export function roleChips(roles: bigint, defs: readonly RoleDef[]): RoleChip[] {
  return decodeRoles(roles, defs).flatMap((role) => {
    const chips: RoleChip[] = [];
    if (role.count > 0) chips.push({ name: role.name, admin: false, count: role.count, hint: role.hint });
    if (role.adminCount > 0) chips.push({ name: role.name, admin: true, count: role.adminCount, hint: role.hint });
    return chips;
  });
}

export const formatChips = (chips: readonly RoleChip[]): string =>
  chips.map((chip) => `${chip.admin ? "admin " : ""}${chip.name} ×${chip.count}`).join(", ");

export const describeRoles = (roles: bigint, defs: readonly RoleDef[]): string => {
  const chips = roleChips(roles, defs);
  return chips.length ? formatChips(chips) : "no roles";
};

export const hasRole = (roles: bigint, offset: number): boolean => ((roles >> BigInt(offset)) & 0xfn) > 0n;

export const holdsAll = (roles: bigint, bitmap: bigint): boolean => (roles & bitmap) === bitmap;

/** The company's root grant on its registries and on its agents' resolvers. */
export const holdsRegistryRoot = (roles: bigint): boolean => holdsAll(roles, COMPANY_REGISTRY_ROOT);
export const holdsResolverRoot = (roles: bigint): boolean => holdsAll(roles, COMPANY_RESOLVER_ROOT);
