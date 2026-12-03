// Company namespace: its UserRegistry and the `<company>.eth` registration.
import { type Address, bytesToHex, encodeFunctionData, type Hash } from "viem";
import { userRegistryAbi, verifiableFactoryAbi } from "../abi.js";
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
