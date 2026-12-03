// Acceptance criterion 5: the company revokes an agent; its endpoint key's next write reverts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { createAgent, retireAgent, send } from "../../src/admin/index.js";
import { dnsEncode } from "../../src/dns.js";
import { TEXT_KEYS, textKeyResource } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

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
  it("revokes the endpoint key and clears the endpoint in one tx", async () => {
    expect(await text(TEXT_KEYS.ENDPOINT_MCP)).toBe("https://agent-a.example/mcp");
    const { hash } = await retireAgent(company.clients, {
      name: agent.name,
      resolver: agent.resolver,
      endpointKey: KEY,
    });
    expect((await fork.publicClient.getTransactionReceipt({ hash })).status).toBe("success");

    const roles = await fork.publicClient.readContract({
      address: agent.resolver,
      abi: permissionedResolverAbi,
      functionName: "roles",
      args: [textKeyResource(TEXT_KEYS.ENDPOINT_MCP), KEY],
    });
    expect(roles).toBe(0n);
    expect(await text(TEXT_KEYS.ENDPOINT_MCP)).toBeNull();
    expect(await text(TEXT_KEYS.CONTEXT)).toBe("Test agent");
  }, 60_000);

  it("the endpoint key's next write reverts", async () => {
    await expect(publishEndpoint("https://agent-a.example/mcp")).rejects.toThrow(/EACUnauthorizedAccountRoles/);
  }, 30_000);
});
