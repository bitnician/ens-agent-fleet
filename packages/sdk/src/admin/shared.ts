// ANTI-PATTERN, for the attack demo only (criterion 9). Never use this for real agents: rule 2 is one resolver per
// name. It reproduces the ENS App default, one resolver shared by several names, where a grant on a record key
// (agent-endpoint[mcp]) is not limited to one name, so each agent's key can write every other agent's endpoint.
import { type Address, encodeFunctionData, type Hash, maxUint64, zeroAddress } from "viem";
import { normalize } from "viem/ens";
import { permissionedResolverAbi, userRegistryAbi, verifiableFactoryAbi } from "../abi.js";
import type { Deployments } from "../deployments.js";
import { COMPANY_RESOLVER_ROOT, TEXT_KEYS } from "../roles.js";
import { companyAccount, randomSalt } from "./company.js";
import { type AdminClients, send } from "./send.js";

/**
 * Deploys one PermissionedResolver (company holds every root role), registers each label as a reserved entry in
 * `registry` pointing at it, and grants each agent's endpoint key SET_TEXT on agent-endpoint[mcp].
 */
export async function createSharedResolverAgents(
  clients: AdminClients,
  opts: {
    deployments: Deployments;
    registry: Address;
    companyName: string;
    agents: { label: string; endpointKey: Address }[];
    salt?: bigint;
  },
): Promise<{ resolver: Address; names: string[]; hashes: { step: string; hash: Hash }[] }> {
  const { deployments, registry, agents, salt = randomSalt() } = opts;
  for (const { label } of agents) {
    if (label.includes(".") || normalize(label) !== label)
      throw new Error(`createSharedResolverAgents: "${label}" is not a normalized label`);
  }
  const init = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "initialize",
    args: [[{ account: companyAccount(clients), roleBitmap: COMPANY_RESOLVER_ROOT }], []],
  });
  const deployed = await send(clients, {
    address: deployments.ens.verifiableFactory,
    abi: verifiableFactoryAbi,
    functionName: "deployProxy",
    args: [deployments.ens.permissionedResolverImpl, salt, init],
  });
  const resolver = deployed.result;
  const hashes = [{ step: "deployResolver", hash: deployed.hash }];

  const endpointSetter = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: ["0x", TEXT_KEYS.ENDPOINT_MCP, ""],
  });
  for (const { label, endpointKey } of agents) {
    const register = await send(clients, {
      address: registry,
      abi: userRegistryAbi,
      functionName: "register",
      args: [label, zeroAddress, zeroAddress, resolver, 0n, maxUint64],
    });
    const grant = await send(clients, {
      address: resolver,
      abi: permissionedResolverAbi,
      functionName: "grantSetterRoles",
      args: [endpointSetter, endpointKey],
    });
    hashes.push({ step: `register ${label}`, hash: register.hash }, { step: `grant ${label}`, hash: grant.hash });
  }
  const companyName = normalize(opts.companyName);
  return { resolver, names: agents.map(({ label }) => `${label}.${companyName}`), hashes };
}
