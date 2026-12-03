// Acceptance criterion 7: a nested agent `child.agent-a` resolves through its own resolver, out of agent-a's reach.
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi, userRegistryAbi } from "../../src/abi.js";
import { attachSubregistry, createAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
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
let child: Awaited<ReturnType<typeof createAgent>>;
let sub: Awaited<ReturnType<typeof attachSubregistry>>;
const ur = () => fork.deployments.ens.universalResolver;
const text = (name: string, key: string) => fork.publicClient.getEnsText({ name, key, universalResolverAddress: ur() });
const writeEndpoint = async (as: Address, resolver: Address, name: string, url: string) =>
  send(
    { publicClient: fork.publicClient, walletClient: await fork.actor(as) },
    {
      address: resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(name), TEXT_KEYS.ENDPOINT_MCP, url],
    },
  );

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  const common = { deployments: fork.deployments, context: "Test agent", identity: IDENTITY as Address };
  a = await createAgent(company.clients, {
    ...common,
    registry: company.registry,
    companyName: company.name,
    label: "agent-a",
    endpointKey: KEY_A,
  });
  sub = await attachSubregistry(company.clients, {
    deployments: fork.deployments,
    parentRegistry: company.registry,
    label: "agent-a",
  });
  child = await createAgent(company.clients, {
    ...common,
    registry: sub.registry,
    companyName: a.name,
    label: "child",
    endpointKey: KEY_CHILD,
  });
}, 240_000);
afterAll(() => fork?.stop());

describe("nested agent", () => {
  it("links the child registry both ways under agent-a", async () => {
    const read = fork.publicClient.readContract;
    const subregistry = await read({
      address: company.registry,
      abi: userRegistryAbi,
      functionName: "getSubregistry",
      args: ["agent-a"],
    });
    expect(subregistry).toBe(sub.registry);
    const parent = await read({ address: sub.registry, abi: userRegistryAbi, functionName: "getParent" });
    expect(parent).toEqual([company.registry, "agent-a"]);
  });

  it("resolves child.agent-a through its own resolver, and agent-a through its own", async () => {
    expect(child.name).toBe(`child.agent-a.${company.name}`);
    expect(child.resolver).not.toBe(a.resolver);
    expect(await fork.publicClient.getEnsResolver({ name: child.name, universalResolverAddress: ur() })).toBe(
      child.resolver,
    );
    expect(await fork.publicClient.getEnsResolver({ name: a.name, universalResolverAddress: ur() })).toBe(a.resolver);
  });

  it("only the child's endpoint key controls the child's endpoint", async () => {
    await writeEndpoint(KEY_CHILD, child.resolver, child.name, "https://child.example/mcp");
    // agent-a's key can write the child's name on its OWN resolver (keys are scoped by record, not name) ...
    await writeEndpoint(KEY_A, a.resolver, child.name, "https://evil.example/mcp");
    // ... but clients never read it, since the child resolves through its own resolver,
    expect(await text(child.name, TEXT_KEYS.ENDPOINT_MCP)).toBe("https://child.example/mcp");
    // and agent-a's key has no role on the child's resolver.
    const write = writeEndpoint(KEY_A, child.resolver, child.name, "https://evil.example/mcp");
    await expect(write).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 60_000);
});
