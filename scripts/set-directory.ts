// Publishes agent-directory on the company name: the active agents in the project file. The first run gives the
// company name its own resolver (and records it); later runs replace the list. Then lists the agents as clients see
// them, through a fresh client.
// Usage: pnpm -C scripts set-directory [--rpc-url <anvil fork>]
import { listAgents } from "@fleet/sdk";
import { deployCompanyResolver, setAgentDirectory } from "@fleet/sdk/admin";
import { createPublicClient, http, type PublicClient } from "viem";
import { sepolia } from "viem/chains";
import { connect, scriptArgs } from "./lib/clients.js";
import { directoryLabels, readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({});
const { clients, deployments, live, txLink } = await connect(args["rpc-url"]);
const { company, agents = {} } = readProject(live);
if (!company) throw new Error("no company in the project file: run setup-company first");
const labels = directoryLabels(agents);
console.log(`agent-directory for ${company.name}: ${labels.join(",") || "(empty)"}`);

if (!company.resolver) {
  const { resolver, hashes } = await deployCompanyResolver(clients, {
    deployments,
    label: company.label,
    agents: labels,
  });
  console.log(`company resolver ${resolver}`);
  for (const [step, h] of Object.entries(hashes)) console.log(`  ${step} ${txLink(h)}`);
  saveProject(live, (p) => ({ ...p, company: { ...company, resolver } }));
} else {
  const { hash } = await setAgentDirectory(clients, {
    resolver: company.resolver,
    companyName: company.name,
    agents: labels,
  });
  console.log(`updated agent-directory on ${company.resolver}\n  ${txLink(hash)}`);
}

const rpc = args["rpc-url"] ?? process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const fresh = createPublicClient({ chain: sepolia, transport: http(rpc) }) as PublicClient;
const listed = await listAgents(fresh, company.name);
console.log(`listAgents(${listed.company}) at block ${listed.blockNumber}:`);
for (const a of listed.agents) {
  console.log("agent" in a ? `  ok  ${a.name} endpoint=${a.agent.endpoint ?? "-"}` : `  BAD ${a.name}: ${a.rejected}`);
}
