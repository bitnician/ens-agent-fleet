// Creates an agent under the company recorded by setup-company: own resolver, reserved entry, endpoint-key grant.
// Usage: pnpm -C scripts create-agent --label agent-a --context "..." --identity 0x.. --endpoint-key 0x.. [--rpc-url <url>]
import { createAgent } from "@fleet/sdk/admin";
import { type Address, getAddress, isAddress } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { type AgentRecord, readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({
  label: { type: "string" },
  context: { type: "string" },
  identity: { type: "string" },
  "endpoint-key": { type: "string" },
});
const { label, context, identity, "endpoint-key": endpointKey } = args;
if (!label || !context || !identity || !endpointKey || !isAddress(identity) || !isAddress(endpointKey)) {
  throw new Error("usage: create-agent --label <label> --context <text> --identity <address> --endpoint-key <address>");
}

const { clients, deployments, live, txLink } = await connect(args["rpc-url"]);
const { company, agents = {} } = readProject(live);
if (!company) throw new Error("no company in the project file: run setup-company first");
if (agents[label] && !agents[label].retired) throw new Error(`${label} already exists and is not retired`);

const agent = await createAgent(clients, {
  deployments,
  registry: company.registry,
  companyName: company.name,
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
};
saveProject(live, (p) => ({ ...p, agents: { ...p.agents, [label]: record } }));

// Invariant: no two names share a resolver. Checked through the Universal Resolver, as clients see it.
const universalResolverAddress = deployments.ens.universalResolver;
const seen = new Map<Address, string>();
for (const { name, retired } of Object.values({ ...agents, [label]: record })) {
  if (retired) continue;
  const resolver = await clients.publicClient.getEnsResolver({ name, universalResolverAddress });
  const other = seen.get(resolver);
  if (other) throw new Error(`invariant broken: ${name} and ${other} share resolver ${resolver}`);
  seen.set(resolver, name);
}
console.log(`invariant ok: ${seen.size} active agents, ${seen.size} distinct resolvers`);
