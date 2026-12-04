// Acceptance criterion 9 (setup): the ENS App default shape, several names on one resolver with key-scoped grants.
import type { Address } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionedResolverAbi } from "../../src/abi.js";
import { createSharedResolverAgents } from "../../src/admin/index.js";
import { RESOLVER_ROLES, TEXT_KEYS, textKeyResource } from "../../src/roles.js";
import { setupCompany } from "../company.js";
import { type Fork, startFork } from "../fork.js";

const COMPANY = "0x00000000000000000000000000000000c0a1be12";
const KEY_A: Address = "0x00000000000000000000000000000000e7d9001a";
const KEY_B: Address = "0x00000000000000000000000000000000e7d9001b";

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
