"use client";

import type { ListedAgent, ResolvedAgent } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { type AgentList, useAgentList } from "@/components/agents/use-agents";
import { publicClient } from "@/lib/chain";
import { company } from "@/lib/company";
import {
  checkDistinctResolvers,
  type InvariantResult,
  labelFromName,
  lastLabel,
  type RegistryEntry,
  readRegistryEntry,
  registryForLabel,
} from "@/lib/namespace";

export type OverviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; entries: Map<string, RegistryEntry>; invariant: InvariantResult };

type ResolvedListed = Extract<ListedAgent, { agent: ResolvedAgent }>;

/** The public agent list plus each name's registry entry and the one-resolver invariant. */
export function useOverview(): { list: AgentList; overview: OverviewState } {
  const list = useAgentList();
  return { list, overview: useOverviewEntries(list) };
}

function useOverviewEntries(list: AgentList): OverviewState {
  const [state, setState] = useState<OverviewState>({ status: "idle" });

  useEffect(() => {
    if (list.status !== "done") {
      setState({ status: "idle" });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    (async () => {
      const resolved = list.agents.filter((agent): agent is ResolvedListed => "agent" in agent);
      const entries = await Promise.all(
        resolved.map(async (listed) => {
          const label = labelFromName(listed.name);
          const registry = await registryForLabel(publicClient, company.registry, label);
          return readRegistryEntry(publicClient, registry, lastLabel(label), listed.name);
        }),
      );
      const byName = new Map(entries.map((entry) => [entry.name, entry]));
      const invariant = await checkDistinctResolvers(
        publicClient,
        resolved.map((listed) => {
          const entry = byName.get(listed.name);
          if (!entry) throw new Error(`overview: no registry entry for ${listed.name}`);
          return { name: listed.name, registry: entry.registry };
        }),
      );
      if (live) setState({ status: "done", entries: byName, invariant });
    })().catch((error: Error) => {
      if (live) setState({ status: "error", message: error.message.split("\n")[0] || "unknown error" });
    });
    return () => {
      live = false;
    };
  }, [list]);

  return state;
}
