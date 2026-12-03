import { recoverTypedDataAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { namehash } from "viem/ens";
import { describe, expect, it } from "vitest";
import { type EndpointChallenge, fromWire, toWire, typedChallenge } from "../src/challenge.js";

const signer = privateKeyToAccount(generatePrivateKey());
const challenge: EndpointChallenge = {
  ensName: "agent-a.agentfleet.eth",
  node: namehash("agent-a.agentfleet.eth"),
  protocol: "mcp",
  endpoint: "https://agent-a.example/mcp",
  signer: signer.address,
  audience: "verifier.example",
  nonce: `0x${"ab".repeat(32)}`,
  issuedAt: 1_700_000_000n,
  expiresAt: 1_700_000_300n,
};

describe("challenge wire format", () => {
  it("round-trips through JSON with uint64 fields as decimal strings", () => {
    const json = JSON.parse(JSON.stringify(toWire(challenge)));
    expect(json.issuedAt).toBe("1700000000");
    expect(fromWire(json)).toEqual(challenge);
  });

  it.each([
    ["a missing field", { ensName: undefined }],
    ["a number instead of a decimal string", { issuedAt: 1_700_000_000 }],
    ["a value above uint64", { expiresAt: "18446744073709551616" }],
    ["a leading zero", { issuedAt: "01" }],
    ["a short nonce", { nonce: "0xabcd" }],
    ["a bad signer", { signer: "0x1234" }],
    ["a non-string endpoint", { endpoint: ["https://x"] }],
  ])("rejects %s", (_, patch) => {
    expect(() => fromWire({ ...toWire(challenge), ...patch })).toThrow(/challenge: /);
  });

  it("rejects a non-object", () => {
    expect(() => fromWire(null)).toThrow(/not an object/);
  });
});

describe("typedChallenge", () => {
  it("signs and recovers under the spec's domain", async () => {
    const typed = typedChallenge(challenge, 11155111);
    expect(typed.domain).toEqual({ name: "ENS Agent Endpoint Proof", version: "1", chainId: 11155111 });
    const signature = await signer.signTypedData(typed);
    expect(await recoverTypedDataAddress({ ...typed, signature })).toBe(signer.address);
  });
});
