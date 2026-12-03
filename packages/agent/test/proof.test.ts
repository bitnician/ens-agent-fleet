import { type EndpointChallenge, toWire, typedChallenge } from "@fleet/sdk";
import { recoverTypedDataAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { namehash } from "viem/ens";
import { describe, expect, it } from "vitest";
import { proofHandler } from "../src/proof.js";

const identity = privateKeyToAccount(generatePrivateKey());
const NAME = "agent-a.agentfleet.eth";
const ENDPOINT = "https://agent-a.example/mcp";
const NOW = 1_700_000_000n;
const handler = proofHandler({
  identity,
  chainId: 11155111,
  serves: [{ ensName: NAME, protocol: "mcp", endpoint: ENDPOINT }],
});
const challenge: EndpointChallenge = {
  ensName: NAME,
  node: namehash(NAME),
  protocol: "mcp",
  endpoint: ENDPOINT,
  signer: identity.address,
  audience: "verifier.example",
  nonce: `0x${"cd".repeat(32)}`,
  issuedAt: NOW,
  expiresAt: NOW + 300n,
};
const ask = (c: Partial<EndpointChallenge>, now = NOW) => handler({ challenge: toWire({ ...challenge, ...c }) }, now);

describe("proofHandler", () => {
  it("signs a served challenge with the identity key under the spec's domain", async () => {
    const res = await ask({});
    expect(res.status).toBe(200);
    const { signature } = res.body as { signature: `0x${string}` };
    expect(await recoverTypedDataAddress({ ...typedChallenge(challenge, 11155111), signature })).toBe(identity.address);
  });

  it("tolerates a verifier clock up to 30 s ahead", async () => {
    expect((await ask({}, NOW - 30n)).status).toBe(200);
    expect((await ask({}, NOW - 31n)).status).toBe(400);
  });

  it.each([
    ["an expired challenge", {}, NOW + 300n],
    ["a lifetime over 300 s", { expiresAt: NOW + 301n }, NOW],
    ["a node that is not the name's namehash", { node: namehash("other.eth") }, NOW],
    ["a name that is not normalized", { ensName: "Agent-A.agentfleet.eth" }, NOW],
  ])("answers 400 to %s", async (_, patch, now) => {
    expect((await ask(patch, now)).status).toBe(400);
  });

  it("answers 400 to malformed bodies", async () => {
    for (const body of [null, {}, { challenge: { ...toWire(challenge), nonce: "0x12" } }]) {
      expect((await handler(body, NOW)).status).toBe(400);
    }
  });

  it.each([
    ["another name", { ensName: "agent-b.agentfleet.eth", node: namehash("agent-b.agentfleet.eth") }],
    ["another endpoint", { endpoint: "https://evil.example/mcp" }],
    ["another protocol", { protocol: "a2a" }],
    ["another signer", { signer: privateKeyToAccount(generatePrivateKey()).address }],
  ])("answers 403 to %s: never a signing oracle", async (_, patch) => {
    expect((await ask(patch)).status).toBe(403);
  });
});
