// Client side of the endpoint proof: build a challenge locally, send it to the agent's server, check the signature.
import { bytesToHex, type Hex, type PublicClient } from "viem";
import { type EndpointChallenge, MAX_TTL_SECONDS, PROOF_PATH, toWire, typedChallenge } from "./challenge.js";
import { AgentRejected, type ResolvedAgent, resolveAgent } from "./resolve.js";

export const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

/** Remembers used nonces until they expire. `consume` returns false for a nonce seen before (a replay). */
export interface NonceStore {
  consume(nonce: Hex, expiresAt: bigint): boolean | Promise<boolean>;
}

/** In-memory nonce store: enough for one verifier process or browser session. */
export class MemoryNonceStore implements NonceStore {
  private readonly seen = new Map<Hex, bigint>();

  consume(nonce: Hex, expiresAt: bigint, now = nowSeconds()): boolean {
    for (const [n, exp] of this.seen) if (exp <= now) this.seen.delete(n);
    const key = nonce.toLowerCase() as Hex;
    if (this.seen.has(key)) return false;
    this.seen.set(key, expiresAt);
    return true;
  }
}

/**
 * Builds the challenge from on-chain values only (verifier rule 2): the server never supplies a field. Fresh 32-byte
 * nonce, lifetime `ttl` seconds (at most 300).
 */
export function buildChallenge(
  agent: ResolvedAgent,
  { audience, now = nowSeconds(), ttl = MAX_TTL_SECONDS }: { audience: string; now?: bigint; ttl?: bigint },
): EndpointChallenge {
  if (!agent.endpoint) throw new Error(`buildChallenge: ${agent.ensName} has no agent-endpoint[mcp]`);
  if (ttl <= 0n || ttl > MAX_TTL_SECONDS) throw new Error(`buildChallenge: ttl must be 1..${MAX_TTL_SECONDS} s`);
  if (!audience) throw new Error("buildChallenge: audience is required");
  return {
    ensName: agent.ensName,
    node: agent.node,
    protocol: "mcp",
    endpoint: agent.endpoint,
    signer: agent.signer.address,
    audience,
    nonce: bytesToHex(crypto.getRandomValues(new Uint8Array(32))),
    issuedAt: now,
    expiresAt: now + ttl,
  };
}

export type ProofResult = { ok: true } | { ok: false; reason: string };

/**
 * Verifier rules 3-4 for a signature returned by the agent's server: the challenge is live and at most 300 s long, the
 * signature is the challenge's signer's (EOA, ERC-1271 or ERC-6492, via `verifyTypedData` on `client`'s chain), and the
 * nonce was not used before. A bad signature does not use up the nonce.
 */
export async function checkProof(
  client: PublicClient,
  challenge: EndpointChallenge,
  signature: Hex,
  { nonceStore, now = nowSeconds() }: { nonceStore: NonceStore; now?: bigint },
): Promise<ProofResult> {
  if (now < challenge.issuedAt || now >= challenge.expiresAt) return { ok: false, reason: "challenge expired" };
  if (challenge.expiresAt - challenge.issuedAt > MAX_TTL_SECONDS)
    return { ok: false, reason: "challenge lifetime too long" };
  let valid = false;
  try {
    valid = await client.verifyTypedData({
      address: challenge.signer,
      signature,
      ...typedChallenge(challenge, await client.getChainId()),
    });
  } catch {
    valid = false; // malformed signature bytes
  }
  if (!valid) return { ok: false, reason: "signature does not match agent-signer" };
  if (!(await nonceStore.consume(challenge.nonce, challenge.expiresAt)))
    return { ok: false, reason: "nonce already used (replay)" };
  return { ok: true };
}

export type VerifyResult = { ok: true; agent: ResolvedAgent } | { ok: false; reason: string; agent?: ResolvedAgent };

export type VerifyOptions = {
  /** Who is verifying (e.g. the dashboard's origin): binds the signature to this verifier. */
  audience: string;
  nonceStore: NonceStore;
  /** Tests only: accept http:// on 127.0.0.1 and localhost. */
  allowInsecureLocalhost?: boolean;
  timeoutMs?: number;
};

/**
 * Verifies that the server behind an agent's `agent-endpoint[mcp]` holds its `agent-signer` key: resolve at one block
 * (own resolver, valid signer), require https, POST a locally built challenge to the endpoint's origin (no redirects),
 * then checkProof. Never throws for a failing agent: returns the first failing rule as `reason`.
 */
export async function verifyAgent(client: PublicClient, name: string, opts: VerifyOptions): Promise<VerifyResult> {
  let agent: ResolvedAgent;
  try {
    agent = await resolveAgent(client, name);
  } catch (e) {
    if (e instanceof AgentRejected) return { ok: false, reason: e.reason };
    throw e;
  }
  const fail = (reason: string): VerifyResult => ({ ok: false, reason, agent });
  if (!agent.endpoint) return fail("no agent-endpoint[mcp]");
  if (agent.signer.chainId !== (await client.getChainId())) return fail("agent-signer is bound to another chain");
  let url: URL;
  try {
    url = new URL(agent.endpoint);
  } catch {
    return fail("agent-endpoint[mcp] is not a URL");
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(opts.allowInsecureLocalhost && local && url.protocol === "http:"))
    return fail("endpoint is not https");

  const challenge = buildChallenge(agent, { audience: opts.audience });
  let signature: unknown;
  try {
    const res = await fetch(new URL(PROOF_PATH, url.origin), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challenge: toWire(challenge) }),
      redirect: "error",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
    if (!res.ok) return fail(`server refused the challenge (${res.status})`);
    signature = ((await res.json()) as { signature?: unknown } | null)?.signature;
  } catch (e) {
    return fail(`endpoint unreachable: ${(e as Error).message}`);
  }
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]*$/.test(signature)) return fail("server returned no signature");
  const proof = await checkProof(client, challenge, signature as Hex, { nonceStore: opts.nonceStore });
  return proof.ok ? { ok: true, agent } : fail(proof.reason);
}
