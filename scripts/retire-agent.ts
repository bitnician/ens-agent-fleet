// Retires an agent: revokes its endpoint key, clears its endpoint and agent-signer, then unregisters its name.
// Usage: pnpm -C scripts retire-agent --label agent-a [--rpc-url <url>]
import { retireAgent } from "@fleet/sdk/admin";
import { connect, scriptArgs } from "./lib/clients.js";
import { activeChildren, readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({ label: { type: "string" } });
if (!args.label) throw new Error("usage: retire-agent --label <label> [--rpc-url <url>]");
const label = args.label;

const { clients, live, txLink } = await connect(args["rpc-url"]);
const { company, agents } = readProject(live);
const agent = agents?.[label];
if (!agent) throw new Error(`no agent ${label} in the project file`);
if (agent.retired) throw new Error(`${label} is already retired`);

if (!company) throw new Error("no company in the project file");
const children = activeChildren(agents ?? {}, label);
if (children.length) throw new Error(`${label} has active nested agents (${children.join(", ")}): retire them first`);
const { hashes } = await retireAgent(clients, { ...agent, registry: agent.registry ?? company.registry });
console.log(`retired ${agent.name}`);
for (const [step, hash] of Object.entries(hashes)) console.log(`  ${step} ${txLink(hash)}`);
saveProject(live, (p) => ({ ...p, agents: { ...p.agents, [label]: { ...agent, retired: true } } }));
