// Criterion 9, demo steps 4-5: the same write by agent A's endpoint key, on two setups made by attack-demo-setup.
// Shared resolver (ENS App default): A overwrites B's endpoint. Own resolvers (our setup): the write reverts, on chain.
// Usage: pnpm -C scripts attack-demo [--rpc-url <anvil fork>]
import { dnsEncode, permissionedResolverAbi, TEXT_KEYS } from "@fleet/sdk";
import { pinnedRead, send } from "@fleet/sdk/admin";
import type { Abi, Address } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { fundKey, sendForbidden } from "./lib/forbidden.js";
import { agentAccount } from "./lib/keys.js";
import { readProject } from "./lib/project.js";
import type { Write } from "./lib/proofs.js";

const B_URL = "https://agent-b.example/mcp";
const EVIL_URL = "https://attacker.example/mcp";

const args = scriptArgs({});
const { clients, deployments, live, txLink, clientsFor } = await connect(args["rpc-url"]);
const demo = readProject(live).attackDemo;
if (!demo) throw new Error("no attack demo in the project file: run attack-demo-setup first");
const keyA = agentAccount("demo-a", "endpoint");
const keyB = agentAccount("demo-b", "endpoint");
const sharedB = demo.shared.agents["shared-b"];
const isoB = demo.isolated.agents["iso-b"];
if (!sharedB || !isoB) throw new Error("the attack demo has no shared-b or iso-b");
if (keyA.address !== demo.isolated.agents["iso-a"]?.endpointKey || keyB.address !== isoB.endpointKey)
  throw new Error("demo-a/demo-b endpoint keys in .env do not match the project file");
await fundKey(clients, keyA, txLink);
await fundKey(clients, keyB, txLink);

const setEndpoint = (resolver: Address, name: string, url: string): Write => ({
  address: resolver,
  abi: permissionedResolverAbi as Abi,
  functionName: "setText",
  args: [dnsEncode(name), TEXT_KEYS.ENDPOINT_MCP, url],
});
/** Reads the endpoint through the universal resolver, as any client would, at a block after our last tx. */
const endpoint = (name: string) =>
  pinnedRead(clients.publicClient, (blockNumber) =>
    clients.publicClient.getEnsText({
      name,
      key: TEXT_KEYS.ENDPOINT_MCP,
      universalResolverAddress: deployments.ens.universalResolver,
      blockNumber,
    }),
  );
async function expectEndpoint(name: string, url: string) {
  const read = await endpoint(name);
  if (read !== url) throw new Error(`FAIL: ${name} reads ${read}, expected ${url}`);
  console.log(`  ${name} agent-endpoint[mcp] = ${read}`);
}

console.log(`\n1. Shared resolver ${demo.shared.resolver} (ENS App default)`);
const b1 = await send(clientsFor(keyB), setEndpoint(demo.shared.resolver, sharedB.name, B_URL) as never);
console.log(`B's key sets its own endpoint\n  ${txLink(b1.hash)}`);
await expectEndpoint(sharedB.name, B_URL);
const attack = await send(clientsFor(keyA), setEndpoint(demo.shared.resolver, sharedB.name, EVIL_URL) as never);
console.log(`A's key writes B's endpoint: ATTACK SUCCEEDED\n  ${txLink(attack.hash)}`);
await expectEndpoint(sharedB.name, EVIL_URL);

console.log(`\n2. One resolver per agent (iso-b's resolver ${isoB.resolver})`);
const b2 = await send(clientsFor(keyB), setEndpoint(isoB.resolver, isoB.name, B_URL) as never);
console.log(`B's key sets its own endpoint\n  ${txLink(b2.hash)}`);
await expectEndpoint(isoB.name, B_URL);
await sendForbidden(
  clientsFor(keyA),
  keyA,
  "A's key writes B's endpoint: BLOCKED",
  setEndpoint(isoB.resolver, isoB.name, EVIL_URL),
  txLink,
);
await expectEndpoint(isoB.name, B_URL);
