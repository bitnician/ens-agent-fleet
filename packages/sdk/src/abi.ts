// ABIs of the live ENSv2 contracts: ensdomains/contracts-v2 branch deploy/mainnet-v2-20261002 (commit 0f10caf).
// Every selector below was checked against the deployed bytecode on Sepolia. Do not take signatures from `main`.
import { parseAbi } from "viem";

/** EnhancedAccessControl errors, shared by registries and resolvers. */
const eacErrors = [
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
  "error EACCannotGrantRoles(uint256 resource, uint256 roleBitmap, address account)",
] as const;

const eacViews = [
  "function roles(uint256 resource, address account) view returns (uint256)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
] as const;

export const verifiableFactoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "function predictProxyAddress(address deployer, uint256 salt) view returns (address)",
  "function verifyContract(address proxy) view returns (address)",
]);

export const userRegistryAbi = parseAbi([
  ...eacErrors,
  ...eacViews,
  "function initialize((address account, uint256 roleBitmap)[] grants)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function setParent(address parent, string label)",
  "function unregister(uint256 anyId)",
  "function setResolver(uint256 anyId, address resolver)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function getResolver(string label) view returns (address)",
  "function getSubregistry(string label) view returns (address)",
  "function getParent() view returns (address parent, string label)",
]);

/** The ETHRegistry (parent of `<company>.eth`) exposes the same read surface as a UserRegistry. */
export const ethRegistryAbi = parseAbi([
  ...eacErrors,
  "function setSubregistry(uint256 anyId, address registry)",
  "function setResolver(uint256 anyId, address resolver)",
  "function getResolver(string label) view returns (address)",
  "function getSubregistry(string label) view returns (address)",
]);

export const permissionedResolverAbi = parseAbi([
  ...eacErrors,
  ...eacViews,
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)",
  "function setText(bytes name, string key, string value)",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function grantRootRoles(uint256 roleBitmap, address account) returns (bool)",
  "function revokeRoles(uint256 resource, uint256 roleBitmap, address account) returns (bool)",
  "function multicall(bytes[] calls) returns (bytes[] results)",
]);

export const ethRegistrarAbi = parseAbi([
  // Selector 0x6be614e3, observed in a fork revert of register() made too soon after commit().
  "error CommitmentTooNew(bytes32 commitment, uint64 validFrom, uint64 blockTimestamp)",
  // The name is minted as an ERC-1155 token: the owner must be an EOA or accept ERC-1155 (a Safe does). Seen on a fork
  // with an EIP-7702-delegated owner.
  "error ERC1155InvalidReceiver(address receiver)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) view returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function isAvailable(string label) view returns (bool)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
]);

/** Sepolia MockUSDC: ERC-20 with a public `mint`, used to pay for `.eth` registrations. */
export const mockUsdcAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);

/** Universal Resolver. `findResolver` returns the resolver for `name` and the byte offset of the name it was set on:
 * offset 0 means the name has its own resolver; anything else means it inherits an ancestor's. */
export const universalResolverAbi = parseAbi([
  "function findResolver(bytes name) view returns (address resolver, bytes32 node, uint256 offset)",
]);
