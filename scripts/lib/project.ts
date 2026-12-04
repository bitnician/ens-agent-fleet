// The `project` section of deployments/sepolia.json: what the live scripts created. Fork rehearsals read and write
// a copy in the temp folder instead, so the real file only ever lists live Sepolia contracts. Each fork gets its own
// copy: one shared copy outlived its fork and pointed the next rehearsal at contracts that did not exist there.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Address } from "viem";

const LIVE_FILE = resolve(import.meta.dirname, "../../deployments/sepolia.json");
let forkFile: string | undefined;

/** The fork's project copy: one per anvil fork, identified by its RPC URL and the block it forked from. */
export function forkFileFor(rpcUrl: string, forkBlock: bigint, dir = tmpdir()): string {
  const id = createHash("sha256").update(`${rpcUrl}@${forkBlock}`).digest("hex").slice(0, 12);
  return join(dir, `ens-agent-fleet-fork-sepolia-${forkBlock}-${id}.json`);
}

/** Selects the fork's project copy for this process (connect() calls it in fork mode). */
export function useForkFile(path: string): void {
  forkFile = path;
}

export type AgentRecord = {
  name: string;
  resolver: Address;
  identity: Address;
  endpointKey: Address;
  /** Registry holding the agent's entry; absent means the company registry. */
  registry?: Address;
  /** Child registry for nested agents under this one, once attached. */
  subregistry?: Address;
  retired?: boolean;
};
/** `resolver` is the company name's own resolver, holding agent-directory (set by set-directory). */
export type Company = { name: string; label: string; registry: Address; resolver?: Address };
/** A replaced company and the agents it had, kept so their grants can still be found and revoked. */
export type ArchivedProject = { company: Company; agents: Record<string, AgentRecord>; replacedAt: string };
/**
 * Criterion 9 demo, in its own `.eth` name: two agents on one shared resolver (the ENS App default) and two with their
 * own resolvers. Kept apart from `company`/`agents` so the directory and the invariant never see the shared resolver.
 */
export type AttackDemo = {
  company: Company;
  shared: { resolver: Address; agents: Record<string, { name: string; endpointKey: Address }> };
  isolated: { agents: Record<string, AgentRecord> };
};
export type Project = {
  company?: Company;
  agents?: Record<string, AgentRecord>;
  previous?: ArchivedProject[];
  attackDemo?: AttackDemo;
};

/** Records the attack demo; refuses to replace one already recorded. */
export function setAttackDemo(project: Project, demo: AttackDemo): Project {
  if (project.attackDemo) throw new Error(`an attack demo is already recorded (${project.attackDemo.company.name})`);
  return { ...project, attackDemo: demo };
}

/** Sets a new company with no agents; the old company and its agents move under `previous`, never dropped. */
export function replaceCompany(project: Project, company: Company, now = new Date().toISOString()): Project {
  const previous = [...(project.previous ?? [])];
  if (project.company) previous.push({ company: project.company, agents: project.agents ?? {}, replacedAt: now });
  return { ...project, company, agents: {}, previous };
}

function file(live: boolean): string {
  if (live) return LIVE_FILE;
  if (!forkFile) throw new Error("no fork project file selected: connect() with --rpc-url selects it");
  if (!existsSync(forkFile)) copyFileSync(LIVE_FILE, forkFile);
  return forkFile;
}

export function readProject(live: boolean): Project {
  return (JSON.parse(readFileSync(file(live), "utf8")).project ?? {}) as Project;
}

export function saveProject(live: boolean, update: (project: Project) => Project): void {
  const path = file(live);
  const json = JSON.parse(readFileSync(path, "utf8"));
  json.project = update(json.project ?? {});
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`saved to ${path}`);
}

/** Keys of the active agents whose entries live in `label`'s child registry (retiring `label` would orphan them). */
export function activeChildren(agents: Record<string, AgentRecord>, label: string): string[] {
  const sub = agents[label]?.subregistry;
  if (!sub) return [];
  return Object.entries(agents)
    .filter(([, a]) => a.registry === sub && !a.retired)
    .map(([key]) => key);
}

/** agent-directory entries: active agents' labels relative to the company name (`agent-a`, `child.agent-a`), sorted. */
export function directoryLabels(agents: Record<string, AgentRecord>): string[] {
  return Object.entries(agents)
    .filter(([, a]) => !a.retired)
    .map(([key]) => key)
    .sort();
}
