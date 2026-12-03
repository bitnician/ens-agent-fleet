// Acceptance criterion 8 (Test 8): verifyAgent against agent servers on localhost, with the agent on a Sepolia fork.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  dnsEncode,
  encodeEvmAddress,
  fromWire,
  MemoryNonceStore,
  permissionedResolverAbi,
  TEXT_KEYS,
  typedChallenge,
  verifyAgent,
} from "@fleet/sdk";
import { createAgent, send } from "@fleet/sdk/admin";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupCompany } from "../../sdk/test/company.js";
import { type Fork, startFork } from "../../sdk/test/fork.js";
import { proofListener } from "../src/http.js";
import { type ProofResponse, proofHandler } from "../src/proof.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const KEY_A = "0x00000000000000000000000000000000e7d9000a";
const identity = privateKeyToAccount(generatePrivateKey());
const attacker = privateKeyToAccount(generatePrivateKey());

let fork: Fork;
let agent: Awaited<ReturnType<typeof createAgent>>;
let real: { server: Server; origin: string };
const servers: Server[] = [];

async function listen(handler: (body: unknown) => Promise<ProofResponse>) {
  const server = createServer(proofListener(handler));
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const setText = async (as: `0x${string}`, name: string, key: string, value: string) =>
  send(
    { publicClient: fork.publicClient, walletClient: await fork.actor(as) },
    {
      address: agent.resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(name), key, value],
    },
  );
const setEndpoint = (url: string) => setText(KEY_A, agent.name, TEXT_KEYS.ENDPOINT_MCP, url);
const opts = () => ({ audience: "verifier.test", nonceStore: new MemoryNonceStore(), allowInsecureLocalhost: true });

beforeAll(async () => {
  fork = await startFork();
  const company = await setupCompany(fork, COMPANY);
  agent = await createAgent(company.clients, {
    deployments: fork.deployments,
    registry: company.registry,
    companyName: company.name,
    label: "agent-a",
    context: "Test agent",
    identity: identity.address,
    endpointKey: KEY_A,
  });
  // The handler's allowlist names the exact endpoint, which includes the port: build it once the port is known.
  let handler: ReturnType<typeof proofHandler> | undefined;
  real = await listen((body) => (handler as ReturnType<typeof proofHandler>)(body));
  const serves = [{ ensName: agent.name, protocol: "mcp" as const, endpoint: `${real.origin}/mcp` }];
  handler = proofHandler({ identity, chainId: sepolia.id, serves });
  await setEndpoint(`${real.origin}/mcp`);
}, 240_000);
afterAll(() => {
  for (const s of servers) s.close();
  fork?.stop();
});

describe("Test 8: verifyAgent", () => {
  it("accepts the real server", async () => {
    const r = await verifyAgent(fork.publicClient, agent.name, opts());
    expect(r).toMatchObject({ ok: true, agent: { endpoint: `${real.origin}/mcp` } });
  });

  it("rejects http:// without the test flag", async () => {
    const r = await verifyAgent(fork.publicClient, agent.name, { ...opts(), allowInsecureLocalhost: false });
    expect(r).toMatchObject({ ok: false, reason: "endpoint is not https" });
  });
});

describe("Test 8: verifyAgent rejects", () => {
  it("a stolen endpoint key pointing the agent at a rogue server that signs with its own key", async () => {
    const rogue = await listen(async (body) => {
      const c = fromWire((body as { challenge: unknown }).challenge);
      return { status: 200, body: { signature: await attacker.signTypedData(typedChallenge(c, sepolia.id)) } };
    });
    await setEndpoint(`${rogue.origin}/mcp`);
    try {
      const r = await verifyAgent(fork.publicClient, agent.name, opts());
      expect(r).toMatchObject({ ok: false, reason: "signature does not match agent-signer" });
    } finally {
      await setEndpoint(`${real.origin}/mcp`);
    }
    expect(await verifyAgent(fork.publicClient, agent.name, opts())).toMatchObject({ ok: true });
  }, 60_000);

  it("a server replaying a signature it captured for an earlier nonce", async () => {
    let captured: `0x${string}` | undefined;
    const replayer = await listen(async (body) => {
      if (!captured) {
        const c = fromWire((body as { challenge: unknown }).challenge);
        captured = await identity.signTypedData(typedChallenge(c, sepolia.id));
      }
      return { status: 200, body: { signature: captured } };
    });
    await setEndpoint(`${replayer.origin}/mcp`);
    try {
      expect(await verifyAgent(fork.publicClient, agent.name, opts())).toMatchObject({ ok: true });
      const r = await verifyAgent(fork.publicClient, agent.name, opts());
      expect(r).toMatchObject({ ok: false, reason: "signature does not match agent-signer" });
    } finally {
      await setEndpoint(`${real.origin}/mcp`);
    }
  }, 60_000);

  it("a server that redirects, even to the real server", async () => {
    const redirector = createServer((_, res) => res.writeHead(307, { location: `${real.origin}/x` }).end());
    servers.push(redirector);
    await new Promise<void>((r) => redirector.listen(0, "127.0.0.1", r));
    await setEndpoint(`http://127.0.0.1:${(redirector.address() as AddressInfo).port}/mcp`);
    try {
      const r = await verifyAgent(fork.publicClient, agent.name, opts());
      expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/^endpoint unreachable/) });
    } finally {
      await setEndpoint(`${real.origin}/mcp`);
    }
  }, 60_000);

  it("evil.agent-a, whose endpoint agent-a's key wrote on agent-a's resolver", async () => {
    const evil = `evil.${agent.name}`;
    await setText(KEY_A, evil, TEXT_KEYS.ENDPOINT_MCP, `${real.origin}/mcp`);
    const r = await verifyAgent(fork.publicClient, evil, opts());
    expect(r).toEqual({ ok: false, reason: `${evil} has no resolver of its own (it inherits a parent's)` });
  }, 60_000);

  it("the real server once the company points agent-signer at another key", async () => {
    await setText(COMPANY, agent.name, TEXT_KEYS.SIGNER, encodeEvmAddress(sepolia.id, attacker.address));
    try {
      const r = await verifyAgent(fork.publicClient, agent.name, opts());
      expect(r).toMatchObject({ ok: false, reason: "server refused the challenge (403)" });
    } finally {
      await setText(COMPANY, agent.name, TEXT_KEYS.SIGNER, encodeEvmAddress(sepolia.id, identity.address));
    }
  }, 60_000);
});
