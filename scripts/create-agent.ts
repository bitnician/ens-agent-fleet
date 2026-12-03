// Creates an agent under the company recorded by setup-company: own resolver, reserved entry, endpoint-key grant.
// Usage: pnpm -C scripts create-agent --label agent-a --context "..." --identity 0x.. --endpoint-key 0x.. [--rpc-url <url>]
// Nested: add --parent agent-a to create child.agent-a.<company> (attaches a child registry under agent-a once).
import { attachSubregistry, createAgent } from "@fleet/sdk/admin";
import { type Address, getAddress, isAddress } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { type AgentRecord, readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({
  label: { type: "string" },
  context: { type: "string" },
  identity: { type: "string" },
  "endpoint-key": { type: "string" },
  parent: { type: "string" },
});
const { label, context, identity, "endpoint-key": endpointKey } = args;
if (!label || !context || !identity || !endpointKey || !isAddress(identity) || !isAddress(endpointKey)) {
  throw new Error("usage: create-agent --label <label> --context <text> --identity <address> --endpoint-key <address>");
}

const { clients, deployments, live, txLink } = await connect(args["rpc-url"]);
const { company, agents = {} } = readProject(live);
if (!company) throw new Error("no company in the project file: run setup-company first");
const key = args.parent ? `${label}.${args.parent}` : label;
if (agents[key] && !agents[key].retired) throw new Error(`${key} already exists and is not retired`);

let registry = company.registry;
let parentName = company.name;
if (args.parent) {
  const parent = agents[args.parent];
  if (!parent || parent.retired) throw new Error(`parent ${args.parent} is not an active agent`);
  if (!parent.subregistry) {
    const parentRegistry = parent.registry ?? company.registry;
    const sub = await attachSubregistry(clients, { deployments, parentRegistry, label: args.parent });
    console.log(`child registry ${sub.registry} under ${parent.name}`);
    for (const [step, hash] of Object.entries(sub.hashes)) console.log(`  ${step} ${txLink(hash)}`);
    parent.subregistry = sub.registry;
    saveProject(live, (p) => ({ ...p, agents: { ...p.agents, [args.parent as string]: parent } }));
  }
  registry = parent.subregistry;
  parentName = parent.name;
}

const agent = await createAgent(clients, {
  deployments,
  registry,
  companyName: parentName,
  label,
  context,
  identity: getAddress(identity),
  endpointKey: getAddress(endpointKey),
});
console.log(`created ${agent.name}, resolver ${agent.resolver}`);
for (const [step, hash] of Object.entries(agent.hashes)) console.log(`  ${step} ${txLink(hash)}`);

const record: AgentRecord = {
  name: agent.name,
  resolver: agent.resolver,
  identity: getAddress(identity),
  endpointKey: getAddress(endpointKey),
  ...(args.parent ? { registry } : {}),
};
saveProject(live, (p) => ({ ...p, agents: { ...p.agents, [key]: record } }));

// Invariant: no two names share a resolver. Checked through the Universal Resolver, as clients see it.
const universalResolverAddress = deployments.ens.universalResolver;
const seen = new Map<Address, string>();
for (const { name, retired } of Object.values({ ...agents, [key]: record })) {
  if (retired) continue;
  const resolver = await clients.publicClient.getEnsResolver({ name, universalResolverAddress });
  const other = seen.get(resolver);
  if (other) throw new Error(`invariant broken: ${name} and ${other} share resolver ${resolver}`);
  seen.set(resolver, name);
}
console.log(`invariant ok: ${seen.size} active agents, ${seen.size} distinct resolvers`);
