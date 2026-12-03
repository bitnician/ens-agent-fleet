// Waiting on chain time, not wall-clock time: commit-reveal checks block.timestamp, and a sleep alone does not
// guarantee a newer block exists (on an anvil fork no block is mined until the next tx).
import type { PublicClient } from "viem";

/** Resolves once the latest block's timestamp is at least `seconds` past the latest block at call time. */
export async function waitForChainTime(
  publicClient: PublicClient,
  seconds: bigint,
  { pollMs = 4_000 }: { pollMs?: number } = {},
): Promise<void> {
  const target = (await publicClient.getBlock({ blockTag: "latest" })).timestamp + seconds;
  while ((await publicClient.getBlock({ blockTag: "latest" })).timestamp < target) {
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
