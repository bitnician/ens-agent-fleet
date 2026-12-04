// Acts as an agent's endpoint key on chain to prove least privilege (criteria 3-5). Each forbidden write is simulated
// (decoded error shown), then sent with fixed gas so a reverted tx hash is on record.
// Usage: pnpm -C scripts prove-endpoint-key --label agent-a --endpoint <url> --other agent-b [--revoked] [--rpc-url <url>]
import { dnsEncode, permissionedResolverAbi, TEXT_KEYS } from "@fleet/sdk";
import { pinnedRead, send } from "@fleet/sdk/admin";
import type { Abi } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { fundKey, sendForbidden } from "./lib/forbidden.js";
import { agentAccount } from "./lib/keys.js";
import { readProject } from "./lib/project.js";
import { forbiddenWrites, type Write } from "./lib/proofs.js";

const args = scriptArgs({
  label: { type: "string" },
  endpoint: { type: "string" },
  other: { type: "string" },
  revoked: { type: "boolean" },
});
if (!args.label || !args.endpoint)
  throw new Error("usage: prove-endpoint-key --label <l> --endpoint <url> [--other <l>]");
const { label, endpoint } = args;

const { clients, live, txLink, clientsFor } = await connect(args["rpc-url"]);
const { company, agents = {} } = readProject(live);
const agent = agents[label];
if (!company || !agent) throw new Error(`no company or no agent ${label} in the project file`);
const key = agentAccount(label, "endpoint");
if (key.address !== agent.endpointKey)
  throw new Error(`${label}'s endpoint key in .env does not match the project file`);
const asKey = clientsFor(key);

await fundKey(clients, key, txLink);
const forbidden = (what: string, call: Write, errors?: string[]) =>
  sendForbidden(asKey, key, what, call, txLink, errors);

const setEndpoint: Write = {
  address: agent.resolver,
  abi: permissionedResolverAbi as Abi,
  functionName: "setText",
  args: [dnsEncode(agent.name), TEXT_KEYS.ENDPOINT_MCP, endpoint],
};

if (args.revoked) {
  await forbidden(`revoked key writes ${label}'s endpoint`, setEndpoint);
} else {
  const { hash } = await send(asKey, setEndpoint as never);
  console.log(`endpoint key set ${label} agent-endpoint[mcp] = ${endpoint}\n  ${txLink(hash)}`);
  const otherAgent = args.other ? agents[args.other] : undefined;
  if (args.other && !otherAgent) throw new Error(`no agent ${args.other} in the project file`);
  const writes = forbiddenWrites({
    label,
    agent,
    registry: agent.registry ?? company.registry,
    key: key.address,
    ...(args.other && otherAgent ? { other: { label: args.other, agent: otherAgent } } : {}),
  });
  for (const w of writes) await forbidden(w.what, w.call, w.errors);
}

// The key never holds a root (resolver-wide) role, before or after any of the above.
const rootRoles = await pinnedRead(clients.publicClient, (blockNumber) =>
  clients.publicClient.readContract({
    address: agent.resolver,
    abi: permissionedResolverAbi,
    functionName: "roles",
    args: [0n, key.address],
    blockNumber,
  }),
);
if (rootRoles !== 0n) throw new Error(`FAIL: ${label}'s endpoint key holds root roles 0x${rootRoles.toString(16)}`);
console.log(`${label}'s endpoint key holds no root role on its resolver`);
