// Criterion 9 setup, in its own `<label>.eth` so the real company is never touched: shared-a and shared-b on one
// shared resolver (the ENS App default), iso-a and iso-b with their own resolvers (our setup). The same two keys
// (demo-a, demo-b from .env, made by gen-agent-keys) act in both. attack-demo then runs the attack.
// Usage: pnpm -C scripts attack-demo-setup --label <label> [--rpc-url <anvil fork>]
import {
  assertDistinctResolvers,
  createAgent,
  createSharedResolverAgents,
  deployCompanyRegistry,
  registerCompany,
} from "@fleet/sdk/admin";
import { connect, scriptArgs } from "./lib/clients.js";
import { agentAccount } from "./lib/keys.js";
import { type AgentRecord, type AttackDemo, readProject, saveProject, setAttackDemo } from "./lib/project.js";

const { label, "rpc-url": rpcUrl } = scriptArgs({ label: { type: "string" } });
if (!label) throw new Error("usage: attack-demo-setup --label <label> [--rpc-url <url>]");

const { clients, deployments, live, waitForCommitment, txLink } = await connect(rpcUrl);
const project = readProject(live);
if (project.attackDemo) throw new Error(`an attack demo is already recorded (${project.attackDemo.company.name})`);
if (project.company?.label === label) throw new Error(`${label}.eth is the real company: pick another label`);
const keys = {
  a: { identity: agentAccount("demo-a", "identity").address, endpointKey: agentAccount("demo-a", "endpoint").address },
  b: { identity: agentAccount("demo-b", "identity").address, endpointKey: agentAccount("demo-b", "endpoint").address },
};
const log = (title: string, hashes: { step: string; hash: `0x${string}` }[]) => {
  console.log(title);
  for (const { step, hash } of hashes) console.log(`  ${step} ${txLink(hash)}`);
};

const { registry, hash } = await deployCompanyRegistry(clients, { deployments });
log(`registry ${registry}`, [{ step: "deployProxy", hash }]);
const registered = await registerCompany(clients, { deployments, label, registry, waitForCommitment });
const name = registered.name;
log(
  `registered ${name}`,
  Object.entries(registered.hashes).map(([step, hash]) => ({ step, hash })),
);

const shared = await createSharedResolverAgents(clients, {
  deployments,
  registry,
  companyName: name,
  agents: [
    { label: "shared-a", endpointKey: keys.a.endpointKey },
    { label: "shared-b", endpointKey: keys.b.endpointKey },
  ],
});
log(`shared resolver ${shared.resolver} for ${shared.names.join(", ")}`, shared.hashes);

const isolated: Record<string, AgentRecord> = {};
for (const [iso, key] of [
  ["iso-a", keys.a],
  ["iso-b", keys.b],
] as const) {
  const created = await createAgent(clients, {
    deployments,
    registry,
    companyName: name,
    label: iso,
    context: "Attack demo: agent with its own resolver",
    ...key,
  });
  log(
    `created ${created.name}, resolver ${created.resolver}`,
    Object.entries(created.hashes).map(([step, hash]) => ({ step, hash })),
  );
  isolated[iso] = { name: created.name, resolver: created.resolver, ...key };
}
await assertDistinctResolvers(
  clients.publicClient,
  Object.values(isolated).map((a) => ({ name: a.name, registry })),
);
console.log("invariant ok: iso-a and iso-b have distinct resolvers");

const demo: AttackDemo = {
  company: { name, label, registry },
  shared: {
    resolver: shared.resolver,
    agents: {
      "shared-a": { name: shared.names[0] as string, endpointKey: keys.a.endpointKey },
      "shared-b": { name: shared.names[1] as string, endpointKey: keys.b.endpointKey },
    },
  },
  isolated: { agents: isolated },
};
saveProject(live, (p) => setAttackDemo(p, demo));
