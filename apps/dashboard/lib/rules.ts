// The verifier's rules, in the order verifyAgent checks them, and which one a failure reason belongs to.
// Reasons are the SDK's own strings (packages/sdk/src/resolve.ts, verify.ts); the UI shows them unchanged.

export type Rule = { id: string; title: string; detail: string; match: RegExp };

export const RULES: Rule[] = [
  {
    id: "own-resolver",
    title: "Name has its own resolver",
    detail: "Not one inherited from a parent name, where another agent's key could write the endpoint.",
    match: /has no resolver/,
  },
  {
    id: "signer",
    title: "agent-signer is set",
    detail: "An ERC-7930 address: the identity key that must sign the challenge.",
    match: /has no agent-signer|malformed agent-signer/,
  },
  {
    id: "endpoint-set",
    title: "agent-endpoint[mcp] is set",
    detail: "Written only by the agent's endpoint key.",
    match: /^no agent-endpoint/,
  },
  {
    id: "signer-chain",
    title: "agent-signer is bound to this chain",
    detail: "The ERC-7930 chain id matches the chain being read.",
    match: /bound to another chain/,
  },
  {
    id: "https",
    title: "Endpoint is an https URL",
    detail: "The challenge is posted to its origin, redirects refused.",
    match: /is not a URL|not https/,
  },
  {
    id: "server",
    title: "Server answers the challenge",
    detail: "A fresh EIP-712 challenge built here from on-chain values only.",
    match: /refused the challenge|unreachable|no signature/,
  },
  {
    id: "signature",
    title: "Signature is from agent-signer",
    detail: "Checked within the challenge's 5-minute lifetime (EOA, ERC-1271 or ERC-6492).",
    match: /challenge expired|lifetime too long|does not match agent-signer/,
  },
  {
    id: "nonce",
    title: "Nonce was not used before",
    detail: "A replayed signature is rejected.",
    match: /nonce already used/,
  },
];

export type RuleStatus = "pending" | "pass" | "fail" | "skipped" | "unknown";
export type RuleState = { rule: Rule; status: RuleStatus; reason?: string };

/** Each rule's state for a verification result; `undefined` while it runs. */
export function ruleStates(result: { ok: true } | { ok: false; reason: string } | undefined): RuleState[] {
  if (!result) return RULES.map((rule) => ({ rule, status: "pending" }));
  if (result.ok) return RULES.map((rule) => ({ rule, status: "pass" }));
  const failed = RULES.findIndex((r) => r.match.test(result.reason));
  if (failed < 0) return RULES.map((rule) => ({ rule, status: "unknown" }));
  return RULES.map((rule, i) => ({
    rule,
    status: i < failed ? "pass" : i === failed ? "fail" : "skipped",
    ...(i === failed ? { reason: result.reason } : {}),
  }));
}
