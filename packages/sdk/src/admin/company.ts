// Company namespace: its UserRegistry and the `<company>.eth` registration.
import { type Address, bytesToHex, encodeFunctionData, type Hash, labelhash, zeroAddress, zeroHash } from "viem";
import { ethRegistrarAbi, ethRegistryAbi, mockUsdcAbi, userRegistryAbi, verifiableFactoryAbi } from "../abi.js";
import type { Deployments } from "../deployments.js";
import { COMPANY_REGISTRY_ROOT } from "../roles.js";
import { type AdminClients, send } from "./send.js";

/** A fresh VerifiableFactory salt. Salts must be unique per deployer. */
export const randomSalt = (): bigint => BigInt(bytesToHex(crypto.getRandomValues(new Uint8Array(32))));

/** The address that signs for the company: the wallet client's account. */
export function companyAccount({ walletClient }: AdminClients): Address {
  if (!walletClient.account) throw new Error("admin: the wallet client has no account");
  return walletClient.account.address;
}

/**
 * Deploys the company's UserRegistry through VerifiableFactory, initialized with the company as root holder of
 * every registry role it needs (and their admins). Never deployed with empty init data.
 */
export async function deployCompanyRegistry(
  clients: AdminClients,
  { deployments, salt = randomSalt() }: { deployments: Deployments; salt?: bigint },
): Promise<{ registry: Address; salt: bigint; hash: Hash }> {
  const init = encodeFunctionData({
    abi: userRegistryAbi,
    functionName: "initialize",
    args: [[{ account: companyAccount(clients), roleBitmap: COMPANY_REGISTRY_ROOT }]],
  });
  const { result, hash } = await send(clients, {
    address: deployments.ens.verifiableFactory,
    abi: verifiableFactoryAbi,
    functionName: "deployProxy",
    args: [deployments.ens.userRegistryImpl, salt, init],
  });
  return { registry: result, salt, hash };
}

const ONE_YEAR = 365n * 24n * 3600n;

/**
 * Registers `<label>.eth` with `registry` as its subregistry, then sets the registry's canonical parent.
 * The company account receives the name as an ERC-1155 token: it must be an EOA or a contract that accepts ERC-1155.
 * Pays in the deployments' MockUSDC (testnets: public mint). Commit-reveal: `waitForCommitment(minAge)` must return
 * once `minAge` seconds have passed on chain (scripts sleep; fork tests warp time).
 */
export async function registerCompany(
  clients: AdminClients,
  opts: {
    deployments: Deployments;
    label: string;
    registry: Address;
    duration?: bigint;
    waitForCommitment: (minAgeSeconds: bigint) => Promise<void>;
  },
): Promise<{ name: string; hashes: Record<"mint" | "approve" | "commit" | "register" | "setParent", Hash> }> {
  const { deployments, label, registry, duration = ONE_YEAR } = opts;
  const { ethRegistrar, ethRegistry, mockUsdc } = deployments.ens;
  const owner = companyAccount(clients);
  const read = clients.publicClient.readContract;
  const registrar = { address: ethRegistrar, abi: ethRegistrarAbi } as const;

  if (!(await read({ ...registrar, functionName: "isAvailable", args: [label] }))) {
    throw new Error(`registerCompany: ${label}.eth is not available`);
  }
  const [base, premium] = await read({
    ...registrar,
    functionName: "getRegisterPrice",
    args: [label, duration, mockUsdc],
  });
  const price = base + premium;
  const mint = await send(clients, { address: mockUsdc, abi: mockUsdcAbi, functionName: "mint", args: [owner, price] });
  const approve = await send(clients, {
    address: mockUsdc,
    abi: mockUsdcAbi,
    functionName: "approve",
    args: [ethRegistrar, price],
  });

  const secret = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const commitArgs = [label, owner, secret, registry, zeroAddress, duration] as const;
  const commitment = await read({ ...registrar, functionName: "makeCommitment", args: [...commitArgs, zeroHash] });
  const commit = await send(clients, { ...registrar, functionName: "commit", args: [commitment] });
  await opts.waitForCommitment(await read({ ...registrar, functionName: "MIN_COMMITMENT_AGE" }));
  const register = await send(clients, {
    ...registrar,
    functionName: "register",
    args: [...commitArgs, mockUsdc, zeroHash],
  });

  const setParent = await send(clients, {
    address: registry,
    abi: userRegistryAbi,
    functionName: "setParent",
    args: [ethRegistry, label],
  });
  const hashes = {
    mint: mint.hash,
    approve: approve.hash,
    commit: commit.hash,
    register: register.hash,
    setParent: setParent.hash,
  };
  return { name: `${label}.eth`, hashes };
}

/**
 * Points an already registered `<label>.eth` at a new company registry: sets the registry's canonical parent, then
 * the ETHRegistry entry's subregistry. Every name in the old registry stops resolving; agents must be re-created.
 */
export async function moveCompanyRegistry(
  clients: AdminClients,
  { deployments, label, registry }: { deployments: Deployments; label: string; registry: Address },
): Promise<{ hashes: Record<"setParent" | "setSubregistry", Hash> }> {
  const { ethRegistry } = deployments.ens;
  const setParent = await send(clients, {
    address: registry,
    abi: userRegistryAbi,
    functionName: "setParent",
    args: [ethRegistry, label],
  });
  const setSubregistry = await send(clients, {
    address: ethRegistry,
    abi: ethRegistryAbi,
    functionName: "setSubregistry",
    args: [BigInt(labelhash(label)), registry],
  });
  return { hashes: { setParent: setParent.hash, setSubregistry: setSubregistry.hash } };
}
