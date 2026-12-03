// EndpointChallenge: the EIP-712 message an agent's server signs to prove it holds the key named in `agent-signer`.
// Project-defined (non-standard) protocol, see the spec's "Endpoint authentication protocol".
import { type Address, getAddress, type Hex, isAddress, isHex, maxUint64 } from "viem";

export const PROOF_PATH = "/.well-known/ens-agent-proof";
/** A challenge lives at most this long (expiresAt - issuedAt). */
export const MAX_TTL_SECONDS = 300n;

export const challengeTypes = {
  EndpointChallenge: [
    { name: "ensName", type: "string" },
    { name: "node", type: "bytes32" },
    { name: "protocol", type: "string" },
    { name: "endpoint", type: "string" },
    { name: "signer", type: "address" },
    { name: "audience", type: "string" },
    { name: "nonce", type: "bytes32" },
    { name: "issuedAt", type: "uint64" },
    { name: "expiresAt", type: "uint64" },
  ],
} as const;

export type EndpointChallenge = {
  ensName: string;
  node: Hex;
  protocol: string;
  endpoint: string;
  signer: Address;
  audience: string;
  nonce: Hex;
  issuedAt: bigint;
  expiresAt: bigint;
};

/** The challenge as JSON: uint64 fields as decimal strings. */
export type WireChallenge = Omit<EndpointChallenge, "issuedAt" | "expiresAt"> & { issuedAt: string; expiresAt: string };

export const challengeDomain = (chainId: number) =>
  ({ name: "ENS Agent Endpoint Proof", version: "1", chainId }) as const;

/** Everything `signTypedData` / `verifyTypedData` need besides the signer and signature. */
export const typedChallenge = (challenge: EndpointChallenge, chainId: number) =>
  ({
    domain: challengeDomain(chainId),
    types: challengeTypes,
    primaryType: "EndpointChallenge",
    message: challenge,
  }) as const;

export const toWire = (c: EndpointChallenge): WireChallenge => ({
  ...c,
  issuedAt: c.issuedAt.toString(),
  expiresAt: c.expiresAt.toString(),
});

const isBytes32 = (v: unknown): v is Hex => typeof v === "string" && isHex(v, { strict: true }) && v.length === 66;
const uint64 = (v: unknown, field: string): bigint => {
  if (typeof v !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(v)) throw new Error(`challenge: bad ${field}`);
  const n = BigInt(v);
  if (n > maxUint64) throw new Error(`challenge: bad ${field}`);
  return n;
};

/** Parses a challenge received as JSON. Throws on any missing, extra-typed or malformed field. */
export function fromWire(raw: unknown): EndpointChallenge {
  if (typeof raw !== "object" || raw === null) throw new Error("challenge: not an object");
  const w = raw as Record<string, unknown>;
  for (const key of ["ensName", "protocol", "endpoint", "audience"] as const) {
    if (typeof w[key] !== "string") throw new Error(`challenge: bad ${key}`);
  }
  if (!isBytes32(w.node)) throw new Error("challenge: bad node");
  if (!isBytes32(w.nonce)) throw new Error("challenge: bad nonce");
  if (typeof w.signer !== "string" || !isAddress(w.signer, { strict: false })) throw new Error("challenge: bad signer");
  return {
    ensName: w.ensName as string,
    node: w.node,
    protocol: w.protocol as string,
    endpoint: w.endpoint as string,
    signer: getAddress(w.signer),
    audience: w.audience as string,
    nonce: w.nonce,
    issuedAt: uint64(w.issuedAt, "issuedAt"),
    expiresAt: uint64(w.expiresAt, "expiresAt"),
  };
}
