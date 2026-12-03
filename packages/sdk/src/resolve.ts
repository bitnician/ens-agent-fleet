// Client-side resolution of agents through the Universal Resolver, with the exact-name resolver rule.
import { type Address, type PublicClient, zeroAddress } from "viem";
import { universalResolverAbi } from "./abi.js";
import { getDeployments } from "./deployments.js";
import { dnsEncode } from "./dns.js";

/** A name that fails a verifier rule. `reason` is shown to users as is. */
export class AgentRejected extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "AgentRejected";
  }
}

/**
 * The resolver set on `name` itself, at `blockNumber`. Throws AgentRejected if the name has none, or only inherits an
 * ancestor's: roles are per record key, so a parent agent's endpoint key can write `agent-endpoint[mcp]` for any
 * name under it on the parent's resolver. Only a name with its own registry entry and resolver is an agent.
 */
export async function ownResolver(client: PublicClient, name: string, blockNumber: bigint): Promise<Address> {
  const { universalResolver } = getDeployments(await client.getChainId()).ens;
  const [resolver, , offset] = await client.readContract({
    address: universalResolver,
    abi: universalResolverAbi,
    functionName: "findResolver",
    args: [dnsEncode(name)],
    blockNumber,
  });
  if (resolver === zeroAddress) throw new AgentRejected(`${name} has no resolver`);
  if (offset !== 0n) throw new AgentRejected(`${name} has no resolver of its own (it inherits a parent's)`);
  return resolver;
}
