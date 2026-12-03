// Invariant: one resolver per name. Read from each name's own registry entry (not through resolution, which would
// return an inherited resolver for a name without an entry), all at one fresh block.
import { type Address, type PublicClient, zeroAddress } from "viem";
import { userRegistryAbi } from "../abi.js";

/**
 * Throws if a name has no resolver of its own in `registry`, or if two names share a resolver. Returns each name's
 * resolver. `registry` is the registry holding the name's entry (the company's, or a child registry when nested).
 */
export async function assertDistinctResolvers(
  publicClient: PublicClient,
  entries: { name: string; registry: Address }[],
): Promise<Map<string, Address>> {
  const blockNumber = await publicClient.getBlockNumber({ cacheTime: 0 });
  const byResolver = new Map<Address, string>();
  const resolvers = new Map<string, Address>();
  for (const { name, registry } of entries) {
    const label = name.split(".")[0] as string;
    const resolver = await publicClient.readContract({
      address: registry,
      abi: userRegistryAbi,
      functionName: "getResolver",
      args: [label],
      blockNumber,
    });
    if (resolver === zeroAddress)
      throw new Error(`invariant broken: ${name} has no resolver of its own in ${registry}`);
    const other = byResolver.get(resolver);
    if (other) throw new Error(`invariant broken: ${name} and ${other} share resolver ${resolver}`);
    byResolver.set(resolver, name);
    resolvers.set(name, resolver);
  }
  return resolvers;
}
