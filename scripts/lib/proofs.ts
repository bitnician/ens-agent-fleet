// The writes an agent's endpoint key must not be able to make (criteria 3-4). prove-endpoint-key sends each one live
// and requires a revert with one of the listed errors.
import { dnsEncode, permissionedResolverAbi, RESOLVER_ROLES, TEXT_KEYS, userRegistryAbi } from "@fleet/sdk";
import { type Abi, type Address, encodeFunctionData, labelhash } from "viem";
import type { AgentRecord } from "./project.js";

export type Write = { address: Address; abi: Abi; functionName: string; args: readonly unknown[] };
export type ForbiddenWrite = { what: string; call: Write; errors: string[] };

const NO_ROLE = ["EACUnauthorizedAccountRoles"];
const NO_GRANT = ["EACUnauthorizedAccountRoles", "EACCannotGrantRoles"];

export function forbiddenWrites(opts: {
  label: string;
  agent: AgentRecord;
  /** Registry holding the agent's entry. */
  registry: Address;
  key: Address;
  other?: { label: string; agent: AgentRecord };
}): ForbiddenWrite[] {
  const { label, agent, key } = opts;
  const resolver = { address: agent.resolver, abi: permissionedResolverAbi as Abi };
  const dns = dnsEncode(agent.name);
  const endpointSetter = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: ["0x", TEXT_KEYS.ENDPOINT_MCP, ""],
  });
  const writes: ForbiddenWrite[] = [
    {
      what: `${label} key sets its own addr`,
      call: { ...resolver, functionName: "setAddress", args: [dns, 60n, key] },
      errors: NO_ROLE,
    },
    {
      what: `${label} key replaces its own agent-signer`,
      call: { ...resolver, functionName: "setText", args: [dns, TEXT_KEYS.SIGNER, "0x00"] },
      errors: NO_ROLE,
    },
    {
      what: `${label} key changes its own resolver in its registry`,
      call: {
        address: opts.registry,
        abi: userRegistryAbi as Abi,
        functionName: "setResolver",
        args: [BigInt(labelhash(agent.name.split(".")[0] as string)), key],
      },
      errors: NO_ROLE,
    },
    {
      what: `${label} key passes its endpoint permission on (grantSetterRoles)`,
      call: { ...resolver, functionName: "grantSetterRoles", args: [endpointSetter, key] },
      errors: NO_GRANT,
    },
    {
      what: `${label} key grants itself a root role (grantRootRoles)`,
      call: { ...resolver, functionName: "grantRootRoles", args: [RESOLVER_ROLES.SET_TEXT, key] },
      errors: NO_GRANT,
    },
  ];
  if (opts.other) {
    writes.push({
      what: `${label} key writes ${opts.other.label}'s endpoint`,
      call: {
        address: opts.other.agent.resolver,
        abi: permissionedResolverAbi as Abi,
        functionName: "setText",
        args: [dnsEncode(opts.other.agent.name), TEXT_KEYS.ENDPOINT_MCP, "https://evil.invalid/mcp"],
      },
      errors: NO_ROLE,
    });
  }
  return writes;
}
