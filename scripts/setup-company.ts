// Creates the company namespace: a UserRegistry (company as root) and `<label>.eth` pointing at it.
// Usage: pnpm -C scripts setup-company --label <label> [--force] [--rpc-url <anvil fork>]
import { deployCompanyRegistry, registerCompany } from "@fleet/sdk/admin";
import { connect, scriptArgs } from "./lib/clients.js";
import { readProject, saveProject } from "./lib/project.js";

const args = scriptArgs({ label: { type: "string" }, force: { type: "boolean" } });
if (!args.label) throw new Error("usage: setup-company --label <label> [--force] [--rpc-url <url>]");
const label = args.label;

const { clients, deployments, live, waitForCommitment, txLink } = await connect(args["rpc-url"]);
const existing = readProject(live).company;
if (live && existing && !args.force) {
  throw new Error(`deployments already list ${existing.name}; pass --force to replace it`);
}

const { registry, hash } = await deployCompanyRegistry(clients, { deployments });
console.log(`registry ${registry}\n  deployProxy ${txLink(hash)}`);

const { name, hashes } = await registerCompany(clients, {
  deployments,
  label,
  registry,
  waitForCommitment,
});
console.log(`registered ${name}`);
for (const [step, h] of Object.entries(hashes)) console.log(`  ${step} ${txLink(h)}`);

saveProject(live, (p) => ({ ...p, company: { name, label, registry }, agents: {} }));
