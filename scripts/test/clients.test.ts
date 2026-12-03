import { createPublicClient, custom } from "viem";
import { describe, expect, it } from "vitest";
import { assertNotAnvil, forkBlock } from "../lib/clients.js";

const node = (version: string | Error) =>
  createPublicClient({
    transport: custom({
      async request({ method }) {
        if (method !== "web3_clientVersion") throw new Error(`unexpected ${method}`);
        if (version instanceof Error) throw version;
        return version;
      },
    }),
  });

describe("assertNotAnvil", () => {
  it("refuses an anvil node in live mode", async () => {
    await expect(assertNotAnvil(node("anvil/v1.4.3"))).rejects.toThrow(/anvil/);
  });

  it("accepts a real Sepolia node, or one that does not report its version", async () => {
    await expect(assertNotAnvil(node("Geth/v1.16.7-stable/linux-amd64/go1.24"))).resolves.toBeUndefined();
    await expect(assertNotAnvil(node(new Error("method not found")))).resolves.toBeUndefined();
  });
});

const nodeInfo = (info: unknown) =>
  createPublicClient({
    transport: custom({
      async request({ method }) {
        if (method !== "anvil_nodeInfo") throw new Error(`unexpected ${method}`);
        if (info instanceof Error) throw info;
        return info;
      },
    }),
  });

describe("forkBlock", () => {
  it("reads the block an anvil fork started from", async () => {
    expect(await forkBlock(nodeInfo({ forkConfig: { forkBlockNumber: 12265388 } }))).toBe(12265388n);
  });

  it("refuses a node that is not an anvil fork", async () => {
    await expect(forkBlock(nodeInfo(new Error("method not found")))).rejects.toThrow(/must be an anvil fork/);
    await expect(forkBlock(nodeInfo({ forkConfig: {} }))).rejects.toThrow(/not a fork/);
  });
});
