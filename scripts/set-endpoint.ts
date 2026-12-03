// The agent's endpoint key publishes its agent-endpoint[mcp] (the only record it may write). Live endpoints must be
// https. The key pays its own gas: top it up first if needed (create-agent funds new keys).
// Usage: pnpm -C scripts set-endpoint --label agent-a --endpoint https://<host>/mcp [--rpc-url <anvil fork>]
import { dnsEncode, permissionedResolverAbi, resolveAgent, TEXT_KEYS } from "@fleet/sdk";
import { send } from "@fleet/sdk/admin";
import { formatEther, parseEther } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { agentAccount } from "./lib/keys.js";
import { readProject } from "./lib/project.js";

const args = scriptArgs({ label: { type: "string" }, endpoint: { type: "string" } });
if (!args.label || !args.endpoint) throw new Error("usage: set-endpoint --label <l> --endpoint <url>");
const { label, endpoint } = args;

const { clients, live, txLink, clientsFor } = await connect(args["rpc-url"]);
if (live && new URL(endpoint).protocol !== "https:") throw new Error("live endpoints must be https://");
const agent = readProject(live).agents?.[label];
if (!agent || agent.retired) throw new Error(`no active agent ${label} in the project file`);
const key = agentAccount(label, "endpoint");
if (key.address !== agent.endpointKey)
  throw new Error(`${label}'s endpoint key in .env does not match the project file`);

const balance = await clients.publicClient.getBalance({ address: key.address });
if (balance < parseEther("0.001")) throw new Error(`${key.address} has ${formatEther(balance)} ETH: top it up first`);
const { hash } = await send(clientsFor(key), {
  address: agent.resolver,
  abi: permissionedResolverAbi,
  functionName: "setText",
  args: [dnsEncode(agent.name), TEXT_KEYS.ENDPOINT_MCP, endpoint],
});
console.log(`${agent.name} agent-endpoint[mcp] = ${endpoint}\n  ${txLink(hash)}`);
const read = await resolveAgent(clients.publicClient, agent.name);
if (read.endpoint !== endpoint) throw new Error(`read back ${read.endpoint}, expected ${endpoint}`);
console.log("read back through the universal resolver: OK");
