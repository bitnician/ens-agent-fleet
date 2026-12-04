import { describe, expect, it } from "vitest";
import { confirmationSatisfied } from "@/components/manage/confirm-transaction";
import { extractHash } from "@/components/manage/use-admin-action";

describe("confirmationSatisfied", () => {
  it("nothing required -> true", () => {
    expect(confirmationSatisfied("", undefined)).toBe(true);
    expect(confirmationSatisfied("anything", undefined)).toBe(true);
  });
  it("typed must equal required (trimmed)", () => {
    expect(confirmationSatisfied("agent-a", "agent-a")).toBe(true);
    expect(confirmationSatisfied("  agent-a  ", "agent-a")).toBe(true);
    expect(confirmationSatisfied("agent-A", "agent-a")).toBe(false);
    expect(confirmationSatisfied("agent-a.agentfleet.eth", "agent-a.agentfleet.eth")).toBe(true);
    expect(confirmationSatisfied("agent", "agent-a")).toBe(false);
    expect(confirmationSatisfied("", "agent-a")).toBe(false);
  });
});

const HASH = `0x${"a".repeat(64)}`;

describe("extractHash", () => {
  it("pulls hash from common shapes", () => {
    expect(extractHash(HASH)).toBe(HASH);
    expect(extractHash({ hash: HASH })).toBe(HASH);
    expect(extractHash({ hash: HASH, result: null })).toBe(HASH);
    expect(extractHash({ hashes: { register: `0x${"b".repeat(64)}`, grant: HASH } })).toBe(HASH); // last wins
    expect(extractHash({ hashes: [{ hash: `0x${"c".repeat(64)}` }, { hash: HASH }] })).toBe(HASH);
  });
  it("rejects non-hashes", () => {
    expect(extractHash(null)).toBeUndefined();
    expect(extractHash(123)).toBeUndefined();
    expect(extractHash({})).toBeUndefined();
    expect(extractHash({ hash: "0x123" })).toBeUndefined();
    expect(extractHash("0xnothex")).toBeUndefined();
  });
});
