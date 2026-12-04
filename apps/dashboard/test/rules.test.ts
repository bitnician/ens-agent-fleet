import { describe, expect, it } from "vitest";
import { RULES, ruleStates } from "../lib/rules";

// Every reason string verifyAgent / resolveAgent / checkProof can return (packages/sdk/src/resolve.ts, verify.ts).
const REASONS: [string, string][] = [
  ["evil.agent-a.agentfleet.eth has no resolver", "own-resolver"],
  ["evil.agent-a.agentfleet.eth has no resolver of its own (it inherits a parent's)", "own-resolver"],
  ["x.agentfleet.eth has no agent-signer", "signer"],
  ["x.agentfleet.eth has a malformed agent-signer (bad version)", "signer"],
  ["no agent-endpoint[mcp]", "endpoint-set"],
  ["agent-signer is bound to another chain", "signer-chain"],
  ["agent-endpoint[mcp] is not a URL", "https"],
  ["endpoint is not https", "https"],
  ["server refused the challenge (404)", "server"],
  ["endpoint unreachable: fetch failed", "server"],
  ["server returned no signature", "server"],
  ["challenge expired", "signature"],
  ["challenge lifetime too long", "signature"],
  ["signature does not match agent-signer", "signature"],
  ["nonce already used (replay)", "nonce"],
];

describe("ruleStates", () => {
  it("lists the rules in the order verifyAgent checks them", () => {
    expect(RULES.map((r) => r.id)).toEqual([
      "own-resolver",
      "signer",
      "endpoint-set",
      "signer-chain",
      "https",
      "server",
      "signature",
      "nonce",
    ]);
  });

  it.each(REASONS)("maps %j to rule %s", (reason, id) => {
    const states = ruleStates({ ok: false, reason });
    const failed = states.findIndex((s) => s.status === "fail");
    expect(states[failed]?.rule.id).toBe(id);
    expect(states[failed]?.reason).toBe(reason);
    expect(states.slice(0, failed).every((s) => s.status === "pass")).toBe(true);
    expect(states.slice(failed + 1).every((s) => s.status === "skipped")).toBe(true);
  });

  it("passes every rule for a verified agent", () => {
    expect(ruleStates({ ok: true }).every((s) => s.status === "pass")).toBe(true);
  });

  it("keeps an unknown reason visible instead of blaming a rule", () => {
    const states = ruleStates({ ok: false, reason: "something new" });
    expect(states.every((s) => s.status === "unknown")).toBe(true);
  });

  it("marks every rule pending while verification runs", () => {
    expect(ruleStates(undefined).every((s) => s.status === "pending")).toBe(true);
  });
});
