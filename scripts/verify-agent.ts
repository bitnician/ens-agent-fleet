// Client check, read-only, no keys: verifies an agent's endpoint the way any client would (resolve, https, signed
// challenge), or lists a company's agents. Exits 1 when an agent is rejected.
// Usage: pnpm -C scripts verify-agent --name agent-a.agentfleet.eth [--audience <id>] [--rpc-url <url>]
//        pnpm -C scripts verify-agent --company agentfleet.eth [--rpc-url <url>]
import { listAgents, MemoryNonceStore, verifyAgent } from "@fleet/sdk";
import { createPublicClient, http, type PublicClient } from "viem";
import { sepolia } from "viem/chains";
import { scriptArgs } from "./lib/clients.js";

const args = scriptArgs({ name: { type: "string" }, company: { type: "string" }, audience: { type: "string" } });
if (!args.name === !args.company) throw new Error("usage: verify-agent (--name <agent> | --company <company.eth>)");
const rpc = args["rpc-url"] ?? process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const client = createPublicClient({ chain: sepolia, transport: http(rpc) }) as PublicClient;
const nonceStore = new MemoryNonceStore();
const audience = args.audience ?? "verify-agent-cli";

const names: string[] = [];
if (args.company) {
  const listed = await listAgents(client, args.company);
  console.log(`${listed.company} agent-directory at block ${listed.blockNumber}:`);
  for (const a of listed.agents) {
    if ("agent" in a) names.push(a.name);
    else console.log(`  REJECTED ${a.name}: ${a.rejected}`);
  }
} else names.push(args.name as string);

let failed = !!args.company && names.length === 0;
for (const name of names) {
  const r = await verifyAgent(client, name, { audience, nonceStore });
  const where = r.agent ? ` (endpoint ${r.agent.endpoint ?? "-"}, signer ${r.agent.signer.address})` : "";
  console.log(r.ok ? `  VERIFIED ${name}${where}` : `  REJECTED ${name}: ${r.reason}${where}`);
  failed ||= !r.ok;
}
process.exitCode = failed ? 1 : 0;
