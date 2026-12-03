// Creates the company namespace: a UserRegistry (company as root) and `<label>.eth` pointing at it.
// Usage: pnpm -C scripts setup-company --label <label> [--force] [--rpc-url <anvil fork>]
//        pnpm -C scripts setup-company --migrate [--rpc-url <anvil fork>]
// --force registers a new name; --migrate keeps the recorded name and points it at a freshly deployed registry.
// Either way the old company and its agents move under `previous` in the project file; agents must be re-created.
import { deployCompanyRegistry, moveCompanyRegistry, registerCompany } from "@fleet/sdk/admin";
import { connect, scriptArgs } from "./lib/clients.js";
import { readProject, replaceCompany, saveProject } from "./lib/project.js";

const args = scriptArgs({ label: { type: "string" }, force: { type: "boolean" }, migrate: { type: "boolean" } });
const usage = "usage: setup-company (--label <label> [--force] | --migrate) [--rpc-url <url>]";
if (args.migrate ? args.label || args.force : !args.label) throw new Error(usage);

const { clients, deployments, live, waitForCommitment, txLink } = await connect(args["rpc-url"]);
const existing = readProject(live).company;
if (args.migrate && !existing) throw new Error("--migrate needs a company in the project file");
if (!args.migrate && live && existing && !args.force) {
  throw new Error(`deployments already list ${existing.name}; pass --force to replace it or --migrate to move it`);
}

const { registry, hash } = await deployCompanyRegistry(clients, { deployments });
console.log(`registry ${registry}\n  deployProxy ${txLink(hash)}`);

let name: string;
let label: string;
if (args.migrate && existing) {
  ({ name, label } = existing);
  const { hashes } = await moveCompanyRegistry(clients, { deployments, label, registry });
  console.log(`moved ${name} from ${existing.registry} to ${registry}`);
  for (const [step, h] of Object.entries(hashes)) console.log(`  ${step} ${txLink(h)}`);
} else {
  label = args.label as string;
  const registered = await registerCompany(clients, { deployments, label, registry, waitForCommitment });
  name = registered.name;
  console.log(`registered ${name}`);
  for (const [step, h] of Object.entries(registered.hashes)) console.log(`  ${step} ${txLink(h)}`);
}

saveProject(live, (p) => replaceCompany(p, { name, label, registry }));
