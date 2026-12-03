// The company name gets its own resolver holding agent-directory.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { deployCompanyResolver, encodeDirectory, setAgentDirectory } from "../../src/admin/index.js";
import { ownResolver } from "../../src/resolve.js";
import { COMPANY_RESOLVER_ROOT, TEXT_KEYS } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be11";

let fork: Fork;
let company: Awaited<ReturnType<typeof setupCompany>>;
let resolver: `0x${string}`;
const directory = () => fork.publicClient.getEnsText({ name: company.name, key: TEXT_KEYS.DIRECTORY });

beforeAll(async () => {
  fork = await startFork();
  company = await setupCompany(fork, COMPANY);
  ({ resolver } = await deployCompanyResolver(company.clients, {
    deployments: fork.deployments,
    label: company.name.replace(/\.eth$/, ""),
    agents: ["agent-a", "agent-b"],
  }));
}, 240_000);
afterAll(() => fork?.stop());

describe("company resolver and agent-directory", () => {
  it("is the company name's own resolver and serves the seeded directory", async () => {
    const block = await fork.publicClient.getBlockNumber({ cacheTime: 0 });
    expect(await ownResolver(fork.publicClient, company.name, block)).toBe(resolver);
    expect(await directory()).toBe("agent-a,agent-b");
  });

  it("gives the company every root role", async () => {
    const roles = await fork.publicClient.readContract({
      address: resolver,
      abi: permissionedResolverAbi,
      functionName: "roles",
      args: [0n, COMPANY],
    });
    expect(roles).toBe(COMPANY_RESOLVER_ROOT);
  });

  it("replaces the directory", async () => {
    await setAgentDirectory(company.clients, {
      resolver,
      companyName: company.name,
      agents: ["agent-a", "child.agent-a"],
    });
    expect(await directory()).toBe("agent-a,child.agent-a");
  });

  it("refuses commas, unnormalized and duplicate labels", () => {
    expect(() => encodeDirectory(["a,b"])).toThrow(/not a normalized label/);
    expect(() => encodeDirectory(["Agent-A"])).toThrow(/not a normalized label/);
    expect(() => encodeDirectory(["a", "a"])).toThrow(/duplicate/);
  });
});
