// Acceptance criterion 5: the company revokes an agent; its endpoint key's next write reverts.
import { decodeFunctionResult, encodeFunctionData, namehash, parseAbi } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { createAgent, retireAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { RESOLVER_ROLES, TEXT_KEYS, textKeyResource } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);
const resolveAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes)"]);
const COMPANY = "0x00000000000000000000000000000000c0a1be11";
const IDENTITY = "0x00000000000000000000000000000000001d0001";
const KEY = "0x00000000000000000000000000000000e7d9000a";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let agent: Awaited<ReturnType<typeof createAgent>>;
const text = (key: string) =>
  fork.publicClient.getEnsText({
    name: agent.name,
    key,
    universalResolverAddress: fork.deployments.ens.universalResolver,
  });
const publishEndpoint = async (url: string) =>
  send(
    { publicClient: fork.publicClient, walletClient: await fork.actor(KEY) },
    {
      address: agent.resolver,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncode(agent.name), TEXT_KEYS.ENDPOINT_MCP, url],
    },
  );

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  agent = await createAgent(company.clients, {
    deployments: fork.deployments,
    registry: company.registry,
    companyName: company.name,
    label: "agent-a",
    context: "Test agent",
    identity: IDENTITY,
    endpointKey: KEY,
  });
  await publishEndpoint("https://agent-a.example/mcp");
}, 180_000);
afterAll(() => fork?.stop());

describe("retireAgent", () => {
  it("revokes the endpoint key, clears the endpoint and agent-signer, then unregisters the name", async () => {
    expect(await text(TEXT_KEYS.ENDPOINT_MCP)).toBe("https://agent-a.example/mcp");
    const { hashes } = await retireAgent(company.clients, {
      name: agent.name,
      registry: company.registry,
      resolver: agent.resolver,
      endpointKey: KEY,
    });
    for (const hash of Object.values(hashes)) {
      expect((await fork.publicClient.getTransactionReceipt({ hash })).status).toBe("success");
    }
    const read = (key: string) =>
      fork.publicClient.readContract({
        address: agent.resolver,
        abi: resolveAbi,
        functionName: "resolve",
        args: [
          dnsEncode(agent.name),
          encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(agent.name), key] }),
        ],
      });
    const roles = await fork.publicClient.readContract({
      address: agent.resolver,
      abi: permissionedResolverAbi,
      functionName: "roles",
      args: [textKeyResource(TEXT_KEYS.ENDPOINT_MCP), KEY],
    });
    expect(roles).toBe(0n);
    // On the resolver itself: endpoint and signer cleared, context kept.
    const decode = async (key: string) =>
      decodeFunctionResult({ abi: textAbi, functionName: "text", data: await read(key) });
    expect(await decode(TEXT_KEYS.ENDPOINT_MCP)).toBe("");
    expect(await decode(TEXT_KEYS.SIGNER)).toBe("");
    expect(await decode(TEXT_KEYS.CONTEXT)).toBe("Test agent");
    // Through the Universal Resolver, as clients see it: the name no longer resolves at all.
    expect(await text(TEXT_KEYS.CONTEXT)).toBeNull();
  }, 60_000);

  it("the label can be registered again after retiring", async () => {
    const again = await createAgent(company.clients, {
      deployments: fork.deployments,
      registry: company.registry,
      companyName: company.name,
      label: "agent-a",
      context: "Replacement",
      identity: IDENTITY,
      endpointKey: "0x00000000000000000000000000000000e7d9000b",
    });
    expect(again.resolver).not.toBe(agent.resolver);
    expect(await text(TEXT_KEYS.CONTEXT)).toBe("Replacement");
  }, 120_000);

  it("the endpoint key's next write reverts", async () => {
    await expect(publishEndpoint("https://agent-a.example/mcp")).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 30_000);

  it("throws when the endpoint key still holds a role after the retire tx", async () => {
    const other = await createAgent(company.clients, {
      deployments: fork.deployments,
      registry: company.registry,
      companyName: company.name,
      label: "agent-b",
      context: "Test agent",
      identity: IDENTITY,
      endpointKey: KEY,
    });
    // An extra grant retireAgent does not know about: a root SET_TEXT for the same key.
    await send(company.clients, {
      address: other.resolver,
      abi: permissionedResolverAbi,
      functionName: "grantRootRoles",
      args: [RESOLVER_ROLES.SET_TEXT, KEY],
    });
    const retire = retireAgent(company.clients, {
      name: other.name,
      registry: company.registry,
      resolver: other.resolver,
      endpointKey: KEY,
    });
    await expect(retire).rejects.toThrow(/still holds roles/);
  }, 120_000);
});
