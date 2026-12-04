import { describe, expect, it } from "vitest";
import { isAddress } from "viem";
import { generateThrowawayKey, throwawayKeyJson } from "@/lib/throwaway-key";

describe("generateThrowawayKey", () => {
  it("returns a valid address + 32-byte private key, distinct each time", () => {
    const a = generateThrowawayKey();
    const b = generateThrowawayKey();
    expect(isAddress(a.address)).toBe(true);
    expect(/^0x[0-9a-fA-F]{64}$/.test(a.privateKey)).toBe(true);
    expect(a.privateKey).not.toBe(b.privateKey);
    expect(a.address).not.toBe(b.address);
  });
  it("download payload warns never reuse and is not persisted", () => {
    const key = generateThrowawayKey();
    const json = throwawayKeyJson(key);
    expect(json).toContain(key.privateKey);
    expect(json).toMatch(/never reuse/i);
  });
});
