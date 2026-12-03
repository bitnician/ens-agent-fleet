// Server side of the endpoint proof: sign a verifier's challenge with the identity key, for served endpoints only.
import { fromWire, MAX_TTL_SECONDS, nowSeconds, typedChallenge } from "@fleet/sdk";
import type { LocalAccount } from "viem";
import { namehash, normalize } from "viem/ens";

/** An (ENS name, protocol, endpoint) this server answers for. `endpoint` is the exact `agent-endpoint[mcp]` value. */
export type Served = { ensName: string; protocol: "mcp"; endpoint: string };

export type ProofResponse = { status: 200 | 400 | 403; body: { signature: `0x${string}` } | { error: string } };

/** Verifiers' clocks may run a little ahead of ours: accept an issuedAt this many seconds in the future. */
const CLOCK_SKEW = 30n;

/**
 * Returns a handler for `POST /.well-known/ens-agent-proof` bodies (`{ challenge }`), independent of the HTTP framework.
 * The identity key signs only live challenges (at most 300 s) for an (ensName, protocol, endpoint) in `serves` and
 * naming this key as signer, so the server never acts as a signing oracle for other names or URLs.
 */
export function proofHandler(opts: { identity: LocalAccount; chainId: number; serves: Served[] }) {
  const served = new Set(opts.serves.map((s) => JSON.stringify([normalize(s.ensName), s.protocol, s.endpoint])));
  const fail = (status: 400 | 403, error: string): ProofResponse => ({ status, body: { error } });

  return async (body: unknown, now = nowSeconds()): Promise<ProofResponse> => {
    let c: ReturnType<typeof fromWire>;
    try {
      c = fromWire((body as { challenge?: unknown } | null)?.challenge);
      if (normalize(c.ensName) !== c.ensName || namehash(c.ensName) !== c.node) return fail(400, "bad name or node");
    } catch {
      return fail(400, "bad challenge");
    }
    if (c.expiresAt - c.issuedAt > MAX_TTL_SECONDS) return fail(400, "challenge lifetime too long");
    if (now + CLOCK_SKEW < c.issuedAt || now >= c.expiresAt) return fail(400, "challenge expired");
    if (!served.has(JSON.stringify([c.ensName, c.protocol, c.endpoint]))) return fail(403, "not served here");
    if (c.signer !== opts.identity.address) return fail(403, "signer is not this server's identity key");
    const signature = await opts.identity.signTypedData(typedChallenge(c, opts.chainId));
    return { status: 200, body: { signature } };
  };
}
