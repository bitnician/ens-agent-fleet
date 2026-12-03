import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type EndpointChallenge, PROOF_PATH, toWire, typedChallenge } from "@fleet/sdk";
import { recoverTypedDataAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { namehash } from "viem/ens";
import { afterAll, describe, expect, it } from "vitest";
import { type AgentServerConfig, agentServerListener } from "../src/server.js";

const NAME = "agent-a.agentfleet.eth";
const ENDPOINT = "https://agent-a.example/mcp";
const identity = privateKeyToAccount(generatePrivateKey());
const attacker = privateKeyToAccount(generatePrivateKey());
const servers: Server[] = [];
afterAll(() => {
  for (const s of servers) s.close();
});

async function start(cfg: Partial<AgentServerConfig>) {
  const full = { mode: "real", key: identity, ensName: NAME, endpoint: ENDPOINT, chainId: 11155111, ...cfg } as const;
  const server = createServer(agentServerListener(full));
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const now = BigInt(Math.floor(Date.now() / 1000));
const challenge: EndpointChallenge = {
  ensName: NAME,
  node: namehash(NAME),
  protocol: "mcp",
  endpoint: ENDPOINT,
  signer: identity.address,
  audience: "test",
  nonce: `0x${"11".repeat(32)}`,
  issuedAt: now,
  expiresAt: now + 300n,
};
const prove = async (origin: string) => {
  const res = await fetch(`${origin}${PROOF_PATH}`, {
    method: "POST",
    body: JSON.stringify({ challenge: toWire(challenge) }),
  });
  const { signature } = (await res.json()) as { signature: `0x${string}` };
  return recoverTypedDataAddress({ ...typedChallenge(challenge, 11155111), signature });
};

describe("agent server", () => {
  it("real mode signs with the identity key", async () => {
    expect(await prove(await start({}))).toBe(identity.address);
  });

  it("rogue mode signs with its own key", async () => {
    expect(await prove(await start({ mode: "rogue", key: attacker }))).toBe(attacker.address);
  });

  it("answers MCP initialize and the whoami tool on the endpoint path", async () => {
    const origin = await start({});
    const rpc = (method: string) =>
      fetch(`${origin}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method }) }).then(
        (r) => r.json() as Promise<{ result: Record<string, unknown> }>,
      );
    expect((await rpc("initialize")).result.serverInfo).toEqual({ name: NAME, version: "0.0.0" });
    expect(JSON.stringify((await rpc("tools/call")).result)).toContain("real server");
    expect((await fetch(`${origin}/other`)).status).toBe(404);
  });
});
