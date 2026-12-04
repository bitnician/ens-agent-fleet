"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { EnsName } from "@/components/ens-name";
import { AddressLink } from "@/components/hex";
import { Button } from "@/components/ui/button";
import { deployments } from "@/lib/chain";
import { AgentCard } from "./agent-card";
import { useAgentList, useVerifyAll } from "./use-agents";

const company = deployments.project.company as { name: string; registry: string; resolver?: string } | undefined;

export function AgentsPanel() {
  const list = useAgentList();
  const { results, run } = useVerifyAll();
  const names = list.status === "done" ? list.agents.filter((a) => "agent" in a).map((a) => a.name) : [];
  const running = Object.values(results).includes("running");

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Agents</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Every agent the company lists in its <span className="font-mono text-[0.9em]">agent-directory</span> record.
          Each one has its own resolver; verify them all to check their servers answer with the published key.
        </p>
      </section>

      {company && (
        <section className="surface flex flex-col gap-6 p-6 sm:p-8 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <AgentAvatar name={company.name} />
            <div className="min-w-0">
              <h2 className="text-xl font-extrabold tracking-tight">
                <EnsName name={company.name} />
              </h2>
              <p className="text-sm text-muted-foreground">
                {list.status === "done"
                  ? `${list.agents.length} listed, read at block ${list.blockNumber}`
                  : "Reading the directory"}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-y-2 text-sm">
            <dt className="font-semibold text-muted-foreground">Registry</dt>
            <dd>
              <AddressLink value={company.registry} />
            </dd>
            {company.resolver && (
              <>
                <dt className="font-semibold text-muted-foreground">Resolver</dt>
                <dd>
                  <AddressLink value={company.resolver} />
                </dd>
              </>
            )}
          </dl>
          <Button
            className="h-12 rounded-2xl px-6 text-base font-bold"
            disabled={!names.length || running}
            onClick={() => run(names)}
          >
            {running ? "Verifying" : "Verify all"}
          </Button>
        </section>
      )}

      {list.status === "loading" && (
        <ul className="grid gap-6 md:grid-cols-2" aria-hidden>
          {[0, 1].map((i) => (
            <li key={i} className="surface h-56 animate-pulse" />
          ))}
        </ul>
      )}
      {list.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          Could not read the directory: {list.message}
        </p>
      )}
      {list.status === "done" &&
        (list.agents.length ? (
          <ul className="grid items-start gap-6 md:grid-cols-2">
            {list.agents.map((a) => (
              <AgentCard key={a.name} listed={a} proof={results[a.name]} />
            ))}
          </ul>
        ) : (
          <p className="surface p-8 text-muted-foreground">
            No agents yet. Create the first one on the Namespace page.
          </p>
        ))}
    </div>
  );
}
