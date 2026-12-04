"use client";

import { type ListedAgent, listAgents, MemoryNonceStore, type VerifyResult, verifyAgent } from "@fleet/sdk";
import { useCallback, useEffect, useState } from "react";
import { companyName, publicClient } from "@/lib/chain";

export type AgentList =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; company: string; blockNumber: bigint; agents: ListedAgent[] };

/** The company's agents from its `agent-directory`, each resolved with the verifier's rules at one block. */
export function useAgentList(): AgentList {
  const [list, setList] = useState<AgentList>({ status: "loading" });
  useEffect(() => {
    let live = true;
    listAgents(publicClient, companyName).then(
      (r) => live && setList({ status: "done", ...r }),
      (e: Error) => live && setList({ status: "error", message: e.message.split("\n")[0] ?? "unknown error" }),
    );
    return () => {
      live = false;
    };
  }, []);
  return list;
}

const nonceStore = new MemoryNonceStore();

/** Runs the full endpoint proof for each name, in parallel; results arrive per name as they finish. */
export function useVerifyAll() {
  const [results, setResults] = useState<Record<string, VerifyResult | "running">>({});
  const run = useCallback((names: string[]) => {
    setResults(Object.fromEntries(names.map((n) => [n, "running"])));
    for (const name of names) {
      verifyAgent(publicClient, name, { audience: window.location.origin, nonceStore })
        .catch((e: Error): VerifyResult => ({ ok: false, reason: `could not read the chain: ${e.message}` }))
        .then((r) => setResults((prev) => ({ ...prev, [name]: r })));
    }
  }, []);
  return { results, run };
}
