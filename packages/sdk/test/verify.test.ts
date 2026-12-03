import { namehash } from "viem/ens";
import { describe, expect, it } from "vitest";
import type { ResolvedAgent } from "../src/resolve.js";
import { buildChallenge, MemoryNonceStore } from "../src/verify.js";

const agent: ResolvedAgent = {
  ensName: "agent-a.agentfleet.eth",
  node: namehash("agent-a.agentfleet.eth"),
  resolver: "0x00000000000000000000000000000000000000aa",
  endpoint: "https://agent-a.example/mcp",
  signer: { chainId: 11155111, address: "0x00000000000000000000000000000000001d0001" },
  context: null,
  records: {},
  blockNumber: 1n,
};

describe("buildChallenge", () => {
  it("fills every field from the resolved agent and a fresh nonce", () => {
    const c = buildChallenge(agent, { audience: "verifier.example", now: 1000n });
    expect(c).toMatchObject({
      ensName: agent.ensName,
      node: agent.node,
      protocol: "mcp",
      endpoint: agent.endpoint,
      signer: agent.signer.address,
      audience: "verifier.example",
      issuedAt: 1000n,
      expiresAt: 1300n,
    });
    expect(c.nonce).toMatch(/^0x[0-9a-f]{64}$/);
    expect(buildChallenge(agent, { audience: "v" }).nonce).not.toBe(c.nonce);
  });

  it("refuses an agent without an endpoint, a lifetime over 300 s and an empty audience", () => {
    expect(() => buildChallenge({ ...agent, endpoint: null }, { audience: "v" })).toThrow(/no agent-endpoint/);
    expect(() => buildChallenge(agent, { audience: "v", ttl: 301n })).toThrow(/ttl/);
    expect(() => buildChallenge(agent, { audience: "" })).toThrow(/audience/);
  });
});

describe("MemoryNonceStore", () => {
  it("accepts a nonce once, case-insensitively, and forgets it after expiry", () => {
    const store = new MemoryNonceStore();
    const nonce = `0x${"ab".repeat(32)}` as const;
    expect(store.consume(nonce, 200n, 100n)).toBe(true);
    expect(store.consume(nonce, 200n, 150n)).toBe(false);
    expect(store.consume(nonce.toUpperCase().replace("0X", "0x") as `0x${string}`, 200n, 150n)).toBe(false);
    expect(store.consume(nonce, 400n, 200n)).toBe(true);
  });
});
