import { createPublicClient, custom } from "viem";
import { describe, expect, it } from "vitest";
import { assertNotAnvil } from "../lib/clients.js";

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
