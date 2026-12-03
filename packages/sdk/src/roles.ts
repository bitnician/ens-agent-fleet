// EnhancedAccessControl role bits of the live ENSv2 contracts (deploy branch 0f10caf), and the record keys we use.
import { keccak256, toBytes } from "viem";

/** Role X's admin role sits 128 bits higher. Admin roles exist only at the root resource (0). */
export const adminOf = (roleBitmap: bigint): bigint => roleBitmap << 128n;

/** RegistryRolesLib */
export const REGISTRY_ROLES = {
  REGISTRAR: 1n << 0n,
  SET_PARENT: 1n << 8n,
  UNREGISTER: 1n << 12n,
  RENEW: 1n << 16n,
  SET_SUBREGISTRY: 1n << 20n,
  SET_RESOLVER: 1n << 24n,
} as const;

/** PermissionedResolverLib */
export const RESOLVER_ROLES = {
  SET_ADDRESS: 1n << 0n,
  SET_TEXT: 1n << 4n,
  SET_CONTENTHASH: 1n << 8n,
  SET_ABI: 1n << 12n,
  SET_INTERFACE: 1n << 16n,
  SET_NAME: 1n << 20n,
  SET_DATA: 1n << 24n,
  SET_LINK: 1n << 28n,
  ALL_SETTERS: 0x11111111n,
  UPGRADE: 1n << 124n,
} as const;

const registryBase =
  REGISTRY_ROLES.REGISTRAR |
  REGISTRY_ROLES.SET_PARENT |
  REGISTRY_ROLES.UNREGISTER |
  REGISTRY_ROLES.RENEW |
  REGISTRY_ROLES.SET_SUBREGISTRY |
  REGISTRY_ROLES.SET_RESOLVER;
const resolverBase = RESOLVER_ROLES.ALL_SETTERS | RESOLVER_ROLES.UPGRADE;

/** Root grant for the company on every UserRegistry it deploys. */
export const COMPANY_REGISTRY_ROOT = registryBase | adminOf(registryBase);
/** Root grant for the company on every agent resolver. Agents never get any of these. */
export const COMPANY_RESOLVER_ROOT = resolverBase | adminOf(resolverBase);

/** Text record keys (ENSIP-26 plus project-defined ones). */
export const TEXT_KEYS = {
  ENDPOINT_MCP: "agent-endpoint[mcp]",
  CONTEXT: "agent-context",
  SIGNER: "agent-signer",
  DIRECTORY: "agent-directory",
} as const;

/** Resolver resource for a text key: permissions are scoped by key, not by name. */
export const textKeyResource = (key: string): bigint => BigInt(keccak256(toBytes(key)));
