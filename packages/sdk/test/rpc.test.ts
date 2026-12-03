import { describe, expect, it } from "vitest";
import { retryWhileBlockMissing } from "../src/rpc.js";

describe("retryWhileBlockMissing", () => {
  it("retries while the node is missing the block, then returns", async () => {
    let calls = 0;
    const read = async () => {
      if (++calls < 3) throw new Error("Details: block not found: 0xbb2712");
      return "ok";
    };
    expect(await retryWhileBlockMissing(read, { delayMs: 1 })).toBe("ok");
    expect(calls).toBe(3);
  });

  it("rethrows other errors at once, and gives up after `tries`", async () => {
    let calls = 0;
    const revert = async () => {
      calls++;
      throw new Error("execution reverted");
    };
    await expect(retryWhileBlockMissing(revert, { delayMs: 1 })).rejects.toThrow(/reverted/);
    expect(calls).toBe(1);
    const lagging = async () => {
      throw new Error("header not found");
    };
    await expect(retryWhileBlockMissing(lagging, { tries: 2, delayMs: 1 })).rejects.toThrow(/header not found/);
  });
});
