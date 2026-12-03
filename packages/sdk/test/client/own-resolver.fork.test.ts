// Verifier rule (security review, finding 1): a name is an agent only if its resolver is set at that exact name.
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { attachSubregistry, createAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { ownResolver } from "../../src/resolve.js";
import { TEXT_KEYS } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const IDENTITY = "0x00000000000000000000000000000000001d0001";
const KEY_A = "0x00000000000000000000000000000000e7d9000a";
const KEY_CHILD = "0x00000000000000000000000000000000e7d900c1";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let a: Awaited<ReturnType<typeof createAgent>>;
const head = () => fork.publicClient.getBlockNumber({ cacheTime: 0 });
const common = () => ({ deployments: fork.deployments, context: "Test agent", identity: IDENTITY as Address });

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  a = await createAgent(company.clients, {
    ...common(),
    registry: company.registry,
    companyName: company.name,
    label: "agent-a",
    endpointKey: KEY_A,
  });
}, 240_000);
afterAll(() => fork?.stop());

describe("ownResolver", () => {
  it("accepts an agent with its own resolver", async () => {
    expect(await ownResolver(fork.publicClient, a.name, await head())).toBe(a.resolver);
  });

  it("rejects evil.agent-a, which inherits agent-a's resolver where agent-a's key wrote an endpoint for it", async () => {
    const evil = `evil.${a.name}`;
    await send(
      { publicClient: fork.publicClient, walletClient: await fork.actor(KEY_A) },
      {
        address: a.resolver,
        abi: permissionedResolverAbi,
        functionName: "setText",
        args: [dnsEncode(evil), TEXT_KEYS.ENDPOINT_MCP, "https://evil.example/mcp"],
      },
    );
    // Plain resolution follows the inherited resolver and returns the record agent-a's key wrote ...
    expect(await fork.publicClient.getEnsText({ name: evil, key: TEXT_KEYS.ENDPOINT_MCP })).toBe(
      "https://evil.example/mcp",
    );
    // ... so the verifier must refuse the name.
    await expect(ownResolver(fork.publicClient, evil, await head())).rejects.toThrow(/no resolver of its own/);
  }, 60_000);

  it("still rejects evil.agent-a once agent-a has a child registry, and accepts the registered child", async () => {
    const sub = await attachSubregistry(company.clients, {
      deployments: fork.deployments,
      parentRegistry: company.registry,
      label: "agent-a",
    });
    const child = await createAgent(company.clients, {
      ...common(),
      registry: sub.registry,
      companyName: a.name,
      label: "child",
      endpointKey: KEY_CHILD,
    });
    const block = await head();
    expect(await ownResolver(fork.publicClient, child.name, block)).toBe(child.resolver);
    await expect(ownResolver(fork.publicClient, `evil.${a.name}`, block)).rejects.toThrow(/no resolver of its own/);
  }, 120_000);

  it("rejects a name with no resolver at all", async () => {
    await expect(ownResolver(fork.publicClient, "agent-a.no-such-company-xyz.eth", await head())).rejects.toThrow(
      /has no resolver/,
    );
  });
});
