// Retires an agent: revokes its endpoint key and clears agent-endpoint[mcp] in one tx.
// Usage: pnpm -C scripts retire-agent --label agent-a [--rpc-url <url>]
import { retireAgent } from "@fleet/sdk/admin";
import { connect, scriptArgs } from "./lib/clients.js";
import { readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({ label: { type: "string" } });
if (!args.label) throw new Error("usage: retire-agent --label <label> [--rpc-url <url>]");
const label = args.label;

const { clients, live, txLink } = await connect(args["rpc-url"]);
const agent = readProject(live).agents?.[label];
if (!agent) throw new Error(`no agent ${label} in the project file`);
if (agent.retired) throw new Error(`${label} is already retired`);

const { hash } = await retireAgent(clients, agent);
console.log(`retired ${agent.name}\n  revoke + clear ${txLink(hash)}`);
saveProject(live, (p) => ({ ...p, agents: { ...p.agents, [label]: { ...agent, retired: true } } }));
