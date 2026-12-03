import type { PublicClient } from "viem";
import { describe, expect, it } from "vitest";
import { waitForChainTime } from "../../src/admin/index.js";

const fakeClient = (timestamps: bigint[]) => {
  let calls = 0;
  const client = {
    getBlock: async () => ({ timestamp: timestamps[Math.min(calls++, timestamps.length - 1)] }),
  } as unknown as PublicClient;
  return { client, calls: () => calls };
};

describe("waitForChainTime", () => {
  it("returns once the latest block is `seconds` past the block it started at", async () => {
    const fake = fakeClient([100n, 100n, 150n, 159n, 160n, 999n]);
    await waitForChainTime(fake.client, 60n, { pollMs: 0 });
    expect(fake.calls()).toBe(5);
  });

  it("returns at once for zero seconds", async () => {
    const fake = fakeClient([100n]);
    await waitForChainTime(fake.client, 0n, { pollMs: 0 });
    expect(fake.calls()).toBe(2);
  });
});
