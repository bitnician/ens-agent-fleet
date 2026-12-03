// Public RPCs are load-balanced and their nodes lag: a read pinned to the head block can hit a node that has not seen
// it yet ("block not found", seen live on publicnode). Such reads are retried until the node catches up.

/** Errors meaning "this node does not have that block yet". */
export const BLOCK_NOT_YET =
  /header not found|unknown block|block not found|could not be found|cannot query|after last accepted/i;

/** Runs `read`, retrying while the serving node is missing the requested block. */
export async function retryWhileBlockMissing<T>(
  read: () => Promise<T>,
  { tries = 30, delayMs = 500 } = {},
): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= tries || !BLOCK_NOT_YET.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
