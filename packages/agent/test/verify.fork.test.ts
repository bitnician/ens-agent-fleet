// Acceptance criterion 8 (Test 8): verifyAgent against agent servers on localhost, with the agent on a Sepolia fork.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dnsEncode, MemoryNonceStore, permissionedResolverAbi, TEXT_KEYS, verifyAgent } from "@fleet/sdk";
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
const setEndpoint = async (url: string) =>
  send(
    { publicClient: fork.publicClient, walletClient: await fork.actor(KEY_A) },
    {
      address: agent.resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(agent.name), TEXT_KEYS.ENDPOINT_MCP, url],
    },
  );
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
