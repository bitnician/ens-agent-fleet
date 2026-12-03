// Verifier rules 3-4 on a fork (verifyTypedData runs the ERC-6492 validator through eth_call).
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { namehash } from "viem/ens";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { typedChallenge } from "../../src/challenge.js";
import type { ResolvedAgent } from "../../src/resolve.js";
import { buildChallenge, checkProof, MemoryNonceStore, nowSeconds } from "../../src/verify.js";
import { type Fork, startFork } from "../fork.js";

const identity = privateKeyToAccount(generatePrivateKey());
const attacker = privateKeyToAccount(generatePrivateKey());
const agent: ResolvedAgent = {
  ensName: "agent-a.agentfleet.eth",
  node: namehash("agent-a.agentfleet.eth"),
  resolver: "0x00000000000000000000000000000000000000aa",
  endpoint: "https://agent-a.example/mcp",
  signer: { chainId: 11155111, address: identity.address },
  context: null,
  records: {},
  blockNumber: 1n,
};

let fork: Fork;
beforeAll(async () => {
  fork = await startFork();
}, 60_000);
afterAll(() => fork?.stop());

const sign = (by: typeof identity, c: ReturnType<typeof buildChallenge>, chainId = 11155111) =>
  by.signTypedData(typedChallenge(c, chainId));

describe("checkProof", () => {
  it("accepts the identity key's signature once, then rejects the replay", async () => {
    const store = new MemoryNonceStore();
    const c = buildChallenge(agent, { audience: "verifier.example" });
    const signature = await sign(identity, c);
    expect(await checkProof(fork.publicClient, c, signature, { nonceStore: store })).toEqual({ ok: true });
    expect(await checkProof(fork.publicClient, c, signature, { nonceStore: store })).toEqual({
      ok: false,
      reason: "nonce already used (replay)",
    });
  });

  it("rejects another key's signature without using up the nonce", async () => {
    const store = new MemoryNonceStore();
    const c = buildChallenge(agent, { audience: "verifier.example" });
    const bad = await checkProof(fork.publicClient, c, await sign(attacker, c), { nonceStore: store });
    expect(bad).toEqual({ ok: false, reason: "signature does not match agent-signer" });
    expect(await checkProof(fork.publicClient, c, await sign(identity, c), { nonceStore: store })).toEqual({
      ok: true,
    });
  });

  it("rejects a signature made for another audience, another chain, or malformed bytes", async () => {
    const c = buildChallenge(agent, { audience: "verifier-x.example" });
    const forX = await sign(identity, c);
    const opts = () => ({ nonceStore: new MemoryNonceStore() });
    const reason = "signature does not match agent-signer";
    expect(await checkProof(fork.publicClient, { ...c, audience: "verifier-y.example" }, forX, opts())).toEqual({
      ok: false,
      reason,
    });
    expect(await checkProof(fork.publicClient, c, await sign(identity, c, 1), opts())).toEqual({ ok: false, reason });
    expect(await checkProof(fork.publicClient, c, "0x1234", opts())).toEqual({ ok: false, reason });
  });

  it("rejects an expired, a not yet valid and a too long-lived challenge", async () => {
    const now = nowSeconds();
    const opts = { nonceStore: new MemoryNonceStore() };
    const old = buildChallenge(agent, { audience: "v", now: now - 1000n });
    expect(await checkProof(fork.publicClient, old, await sign(identity, old), opts)).toEqual({
      ok: false,
      reason: "challenge expired",
    });
    const future = buildChallenge(agent, { audience: "v", now: now + 60n });
    expect(await checkProof(fork.publicClient, future, await sign(identity, future), opts)).toEqual({
      ok: false,
      reason: "challenge expired",
    });
    const long = { ...buildChallenge(agent, { audience: "v" }), expiresAt: now + 3600n };
    expect(await checkProof(fork.publicClient, long, await sign(identity, long), opts)).toEqual({
      ok: false,
      reason: "challenge lifetime too long",
    });
  });
});
