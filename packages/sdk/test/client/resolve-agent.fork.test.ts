// Acceptance criterion 6 (Test 6): viem resolution with no overrides returns the agent's records, through resolveAgent.
import type { Address } from "viem";
import { sepolia } from "viem/chains";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { createAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { resolveAgent } from "../../src/resolve.js";
import { TEXT_KEYS } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const IDENTITY = "0x00000000000000000000000000000000001d0001";
const KEY_A = "0x00000000000000000000000000000000e7d9000a";
const KEY_B = "0x00000000000000000000000000000000e7d9000b";
const ENDPOINT = "https://agent-a.example/mcp";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let a: Awaited<ReturnType<typeof createAgent>>;
let b: Awaited<ReturnType<typeof createAgent>>;
const setText = async (as: Address, resolver: Address, name: string, key: string, value: string) =>
  send(
    { publicClient: fork.publicClient, walletClient: await fork.actor(as) },
    { address: resolver, abi: permissionedResolverAbi, functionName: "setText", args: [dnsEncode(name), key, value] },
  );

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  const common = { deployments: fork.deployments, registry: company.registry, companyName: company.name };
  a = await createAgent(company.clients, {
    ...common,
    label: "agent-a",
    context: "Trading agent",
    identity: IDENTITY,
    endpointKey: KEY_A,
  });
  b = await createAgent(company.clients, {
    ...common,
    label: "agent-b",
    context: "Research agent",
    identity: IDENTITY,
    endpointKey: KEY_B,
  });
  await setText(KEY_A, a.resolver, a.name, TEXT_KEYS.ENDPOINT_MCP, ENDPOINT);
}, 240_000);
afterAll(() => fork?.stop());

describe("Test 6: resolveAgent with viem defaults", () => {
  it("uses viem's default Universal Resolver, which is the deployments file's", () => {
    expect(sepolia.contracts.ensUniversalResolver.address.toLowerCase()).toBe(
      fork.deployments.ens.universalResolver.toLowerCase(),
    );
  });

  it("returns endpoint, decoded signer, context and extra keys, read at one block", async () => {
    const agent = await resolveAgent(fork.publicClient, a.name.toUpperCase(), { keys: ["url", TEXT_KEYS.CONTEXT] });
    expect(agent).toMatchObject({
      ensName: a.name,
      resolver: a.resolver,
      endpoint: ENDPOINT,
      signer: { chainId: sepolia.id, address: IDENTITY },
      context: "Trading agent",
      records: { url: "", [TEXT_KEYS.CONTEXT]: "Trading agent" },
    });
    expect(agent.blockNumber).toBe(await fork.publicClient.getBlockNumber({ cacheTime: 0 }));
  });

  it("returns a null endpoint for an agent that has not published one", async () => {
    expect((await resolveAgent(fork.publicClient, b.name)).endpoint).toBeNull();
  });

  it("rejects an agent whose agent-signer is cleared, then one whose agent-signer is malformed", async () => {
    await setText(COMPANY, b.resolver, b.name, TEXT_KEYS.SIGNER, "");
    await expect(resolveAgent(fork.publicClient, b.name)).rejects.toThrow(/has no agent-signer/);
    await setText(COMPANY, b.resolver, b.name, TEXT_KEYS.SIGNER, "0x1234");
    await expect(resolveAgent(fork.publicClient, b.name)).rejects.toThrow(/malformed agent-signer/);
  }, 60_000);

  it("reads at a pinned block when given one", async () => {
    const before = await fork.publicClient.getBlockNumber({ cacheTime: 0 });
    await setText(KEY_A, a.resolver, a.name, TEXT_KEYS.ENDPOINT_MCP, "https://moved.example/mcp");
    expect((await resolveAgent(fork.publicClient, a.name, { blockNumber: before })).endpoint).toBe(ENDPOINT);
    expect((await resolveAgent(fork.publicClient, a.name)).endpoint).toBe("https://moved.example/mcp");
  }, 60_000);
});
