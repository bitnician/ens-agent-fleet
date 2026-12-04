// The company section of deployments/<chain>.json, validated once. Addresses are data; authority is read on chain.
import { type Address, getAddress, isAddress } from "viem";
import { deployments } from "@/lib/chain";

type CompanyData = {
  name?: unknown;
  label?: unknown;
  registry?: unknown;
  resolver?: unknown;
  owner?: unknown;
};

type AgentData = {
  name?: unknown;
  resolver?: unknown;
  identity?: unknown;
  endpointKey?: unknown;
  registry?: unknown;
  subregistry?: unknown;
  retired?: unknown;
};

const raw = deployments.project.company as CompanyData | undefined;

function toAddress(value: unknown, path: string): Address | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !isAddress(value, { strict: false })) {
    throw new Error(`deployments: ${path} is not an address`);
  }
  return getAddress(value);
}

function readAddress(field: keyof CompanyData): Address | undefined {
  return toAddress(raw?.[field], `project.company.${field}`);
}

const registry = readAddress("registry");
if (!registry) throw new Error("deployments: project.company.registry is missing");

export const company = {
  name: typeof raw?.name === "string" ? raw.name : "",
  label: typeof raw?.label === "string" ? raw.label : "",
  registry,
  resolver: readAddress("resolver"),
  /** Display label from the deployments file. Never compare it to an account to authorize a write. */
  owner: readAddress("owner"),
} as const;

export type DeploymentAgent = {
  label: string;
  name: string;
  resolver?: Address;
  identity?: Address;
  endpointKey?: Address;
  registry?: Address;
  subregistry?: Address;
  retired: boolean;
};

const agentsRaw = deployments.project.agents as Record<string, AgentData | undefined> | undefined;

/** The agent keys recorded in the deployments file, for display only: the roles matrix reads the chain. */
export const deploymentAgents: Record<string, DeploymentAgent> = Object.fromEntries(
  Object.entries(agentsRaw ?? {}).map(([label, data]) => {
    const agent = data ?? {};
    return [
      label,
      {
        label,
        name: typeof agent.name === "string" ? agent.name : `${label}.${company.name}`,
        resolver: toAddress(agent.resolver, `project.agents.${label}.resolver`),
        identity: toAddress(agent.identity, `project.agents.${label}.identity`),
        endpointKey: toAddress(agent.endpointKey, `project.agents.${label}.endpointKey`),
        registry: toAddress(agent.registry, `project.agents.${label}.registry`),
        subregistry: toAddress(agent.subregistry, `project.agents.${label}.subregistry`),
        retired: agent.retired === true,
      },
    ];
  }),
);
