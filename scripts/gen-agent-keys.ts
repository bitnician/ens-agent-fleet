// Generates an agent's identity key and endpoint key, appends them to .env and prints only the addresses.
// The keys never reach stdout, a log or the repo. Usage: pnpm -C scripts gen-agent-keys --label agent-a
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import { scriptArgs } from "./lib/clients.js";
import { agentKeyVars, assertGitIgnored } from "./lib/keys.js";

const ENV_FILE = process.env.FLEET_ENV_FILE ?? resolve(import.meta.dirname, "../.env");

const { label } = scriptArgs({ label: { type: "string" } });
if (!label) throw new Error("usage: gen-agent-keys --label <label>");
assertGitIgnored(ENV_FILE);
const vars = agentKeyVars(label);
const existing = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
for (const name of Object.values(vars)) {
  if (new RegExp(`^${name}=`, "m").test(existing)) throw new Error(`${name} already exists in .env; not overwriting`);
}

const identity = generatePrivateKey();
const endpoint = generatePrivateKey();
const prefix = existing === "" || existing.endsWith("\n") ? "" : "\n";
appendFileSync(ENV_FILE, `${prefix}${vars.identity}=${identity}\n${vars.endpoint}=${endpoint}\n`, { mode: 0o600 });
console.log(`${label}: keys appended to .env as ${vars.identity} and ${vars.endpoint}`);
console.log(`  identity ${privateKeyToAddress(identity)}\n  endpoint ${privateKeyToAddress(endpoint)}`);
