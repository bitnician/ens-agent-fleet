// Acceptance criteria 2 (one resolver per agent via VerifiableFactory) and 3 (reserved entries; only the company can
// change an agent's resolver).
import { type Address, encodeFunctionData, labelhash } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi, userRegistryAbi, verifiableFactoryAbi } from "../../src/abi.js";
import { createAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { decodeEvmAddress } from "../../src/erc7930.js";
import { RESOLVER_ROLES, TEXT_KEYS, textKeyResource } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const IDENTITY = "0x00000000000000000000000000000000001d0001";
const KEY_A = "0x00000000000000000000000000000000e7d9000a";
const KEY_B = "0x00000000000000000000000000000000e7d9000b";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let a: Awaited<ReturnType<typeof createAgent>>;
let b: Awaited<ReturnType<typeof createAgent>>;
const text = (name: string, key: string) =>
  fork.publicClient.getEnsText({ name, key, universalResolverAddress: fork.deployments.ens.universalResolver });

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  const base = { deployments: fork.deployments, registry: company.registry, companyName: company.name };
  const signer = { identity: IDENTITY as Address, context: "Test agent" };
  a = await createAgent(company.clients, { ...base, ...signer, label: "agent-a", endpointKey: KEY_A });
  b = await createAgent(company.clients, { ...base, ...signer, label: "agent-b", endpointKey: KEY_B });
}, 180_000);
afterAll(() => fork?.stop());

describe("createAgent", () => {
  it("gives each agent its own verified PermissionedResolver", async () => {
    const { ens } = fork.deployments;
    expect(a.resolver).not.toBe(b.resolver);
    for (const agent of [a, b]) {
      const impl = await fork.publicClient.readContract({
        address: ens.verifiableFactory,
        abi: verifiableFactoryAbi,
        functionName: "verifyContract",
        args: [agent.resolver],
      });
      expect(impl).toBe(ens.permissionedResolverImpl);
      expect(
        await fork.publicClient.getEnsResolver({ name: agent.name, universalResolverAddress: ens.universalResolver }),
      ).toBe(agent.resolver);
    }
  });

  it("seeds agent-context and an ERC-7930 agent-signer at deploy time", async () => {
    expect(await text(a.name, TEXT_KEYS.CONTEXT)).toBe("Test agent");
    const signer = await text(a.name, TEXT_KEYS.SIGNER);
    expect(decodeEvmAddress(signer ?? "")).toEqual({ chainId: 11155111, address: IDENTITY });
  });

  it("grants the endpoint key SET_TEXT on agent-endpoint[mcp] only, and it can publish its endpoint", async () => {
    const roles = (resource: bigint) =>
      fork.publicClient.readContract({
        address: a.resolver,
        abi: permissionedResolverAbi,
        functionName: "roles",
        args: [resource, KEY_A],
      });
    expect(await roles(0n)).toBe(0n);
    expect(await roles(textKeyResource(TEXT_KEYS.ENDPOINT_MCP))).toBe(RESOLVER_ROLES.SET_TEXT);

    const agentKey = { publicClient: fork.publicClient, walletClient: await fork.actor(KEY_A) };
    await send(agentKey, {
      address: a.resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(a.name), TEXT_KEYS.ENDPOINT_MCP, "https://agent-a.example/mcp"],
    });
    expect(await text(a.name, TEXT_KEYS.ENDPOINT_MCP)).toBe("https://agent-a.example/mcp");
  }, 30_000);

  it("registers a reserved entry whose resolver only the company can change", async () => {
    const setResolver = { address: company.registry, abi: userRegistryAbi, functionName: "setResolver" } as const;
    const args = [BigInt(labelhash("agent-a")), KEY_A] as const;
    const agentKey = { publicClient: fork.publicClient, walletClient: await fork.actor(KEY_A) };
    await expect(send(agentKey, { ...setResolver, args })).rejects.toThrow(/EACUnauthorizedAccountRoles/);
    await expect(fork.publicClient.simulateContract({ ...setResolver, args, account: COMPANY })).resolves.toBeDefined();
  }, 30_000);
});

// Acceptance criterion 4: the endpoint key writes its own agent-endpoint[mcp]; every other write reverts.
describe("endpoint key least privilege", () => {
  const resolverWrite = (resolver: Address) => ({ address: resolver, abi: permissionedResolverAbi }) as const;
  const keyA = async () => ({ publicClient: fork.publicClient, walletClient: await fork.actor(KEY_A) });

  it("cannot set its own agent's address record", async () => {
    const write = send(await keyA(), {
      ...resolverWrite(a.resolver),
      functionName: "setAddress",
      args: [dnsEncode(a.name), 60n, KEY_A],
    });
    await expect(write).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 30_000);

  it("cannot replace its own agent-signer", async () => {
    const write = send(await keyA(), {
      ...resolverWrite(a.resolver),
      functionName: "setText",
      args: [dnsEncode(a.name), TEXT_KEYS.SIGNER, "0x00"],
    });
    await expect(write).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 30_000);

  it("cannot write agent B's endpoint", async () => {
    const write = send(await keyA(), {
      ...resolverWrite(b.resolver),
      functionName: "setText",
      args: [dnsEncode(b.name), TEXT_KEYS.ENDPOINT_MCP, "https://evil.example/mcp"],
    });
    await expect(write).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 30_000);

  it("cannot pass its endpoint permission on to another key", async () => {
    const setter = encodeFunctionData({
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: ["0x", TEXT_KEYS.ENDPOINT_MCP, ""],
    });
    const write = send(await keyA(), {
      ...resolverWrite(a.resolver),
      functionName: "grantSetterRoles",
      args: [setter, KEY_B],
    });
    await expect(write).rejects.toThrow(/EAC(UnauthorizedAccountRoles|CannotGrantRoles)/);
  }, 30_000);

  it("refuses an active label before deploying anything", async () => {
    const nonce = () => fork.publicClient.getTransactionCount({ address: COMPANY });
    const before = await nonce();
    const again = createAgent(company.clients, {
      deployments: fork.deployments,
      registry: company.registry,
      companyName: company.name,
      label: "agent-a",
      context: "Duplicate",
      identity: IDENTITY,
      endpointKey: KEY_A,
    });
    await expect(again).rejects.toThrow(/createAgent: agent-a cannot be registered/);
    expect(await nonce()).toBe(before);
  }, 60_000);
});
