import { describe, expect, it } from "vitest";
import { dnsEncode } from "../src/dns.js";

describe("dnsEncode", () => {
  it("encodes each label with its length and a terminating zero", () => {
    // 07 agent-a 07 company 03 eth 00
    expect(dnsEncode("agent-a.company.eth")).toBe("0x076167656e742d6107636f6d70616e790365746800");
  });

  it("normalizes before encoding", () => {
    expect(dnsEncode("Agent-A.Company.ETH")).toBe(dnsEncode("agent-a.company.eth"));
  });

  it("rejects an invalid name", () => {
    expect(() => dnsEncode("bad..name.eth")).toThrow();
  });
});
