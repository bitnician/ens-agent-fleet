// Acceptance criterion 9: on a shared resolver (the ENS App default shape) agent A's key overwrites agent B's endpoint;
// on our one-resolver-per-agent setup the same write reverts.
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { type AdminClients, createAgent, createSharedResolverAgents, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { RESOLVER_ROLES, TEXT_KEYS, textKeyResource } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be12";
const KEY_A: Address = "0x00000000000000000000000000000000e7d9001a";
const KEY_B: Address = "0x00000000000000000000000000000000e7d9001b";
const IDENTITY: Address = "0x00000000000000000000000000000000001d0002";
const B_URL = "https://agent-b.example/mcp";
const EVIL_URL = "https://attacker.example/mcp";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let shared: Awaited<ReturnType<typeof createSharedResolverAgents>>;

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  shared = await createSharedResolverAgents(company.clients, {
    deployments: fork.deployments,
    registry: company.registry,
    companyName: company.name,
    agents: [
      { label: "shared-a", endpointKey: KEY_A },
      { label: "shared-b", endpointKey: KEY_B },
    ],
  });
}, 180_000);
afterAll(() => fork?.stop());

describe("createSharedResolverAgents", () => {
  it("points every name at the same resolver", async () => {
    expect(shared.names).toEqual([`shared-a.${company.name}`, `shared-b.${company.name}`]);
    for (const name of shared.names) {
      const resolver = await fork.publicClient.getEnsResolver({
        name,
        universalResolverAddress: fork.deployments.ens.universalResolver,
      });
      expect(resolver).toBe(shared.resolver);
    }
  });

  it("grants each endpoint key SET_TEXT on agent-endpoint[mcp] only, never a root role", async () => {
    const roles = (resource: bigint, key: Address) =>
      fork.publicClient.readContract({
        address: shared.resolver,
        abi: permissionedResolverAbi,
        functionName: "roles",
        args: [resource, key],
      });
    for (const key of [KEY_A, KEY_B]) {
      expect(await roles(textKeyResource(TEXT_KEYS.ENDPOINT_MCP), key)).toBe(RESOLVER_ROLES.SET_TEXT);
      expect(await roles(0n, key)).toBe(0n);
    }
  });
});

describe("the same write by agent A's key", () => {
  const asKey = async (key: Address): Promise<AdminClients> => ({
    publicClient: fork.publicClient,
    walletClient: await fork.actor(key),
  });
  const setEndpoint = (resolver: Address, name: string, url: string) =>
    ({
      address: resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(name), TEXT_KEYS.ENDPOINT_MCP, url],
    }) as const;
  const endpoint = (name: string) =>
    fork.publicClient.getEnsText({
      name,
      key: TEXT_KEYS.ENDPOINT_MCP,
      universalResolverAddress: fork.deployments.ens.universalResolver,
    });

  it("overwrites agent B's endpoint on a shared resolver", async () => {
    const nameB = shared.names[1] as string;
    await send(await asKey(KEY_B), setEndpoint(shared.resolver, nameB, B_URL));
    expect(await endpoint(nameB)).toBe(B_URL);
    await send(await asKey(KEY_A), setEndpoint(shared.resolver, nameB, EVIL_URL));
    expect(await endpoint(nameB)).toBe(EVIL_URL);
  }, 60_000);

  it("reverts on isolated resolvers and agent B's endpoint stays", async () => {
    const base = { deployments: fork.deployments, registry: company.registry, companyName: company.name };
    const agent = { context: "Isolated demo agent", identity: IDENTITY };
    await createAgent(company.clients, { ...base, ...agent, label: "iso-a", endpointKey: KEY_A });
    const b = await createAgent(company.clients, { ...base, ...agent, label: "iso-b", endpointKey: KEY_B });
    await send(await asKey(KEY_B), setEndpoint(b.resolver, b.name, B_URL));
    const attack = send(await asKey(KEY_A), setEndpoint(b.resolver, b.name, EVIL_URL));
    await expect(attack).rejects.toThrow(/EACUnauthorizedAccountRoles/);
    expect(await endpoint(b.name)).toBe(B_URL);
  }, 120_000);
});
