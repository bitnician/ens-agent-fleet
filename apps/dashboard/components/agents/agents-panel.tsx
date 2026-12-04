"use client";

import { AddressLink } from "@/components/hex";
import { Button } from "@/components/ui/button";
import { deployments } from "@/lib/chain";
import { AgentRow } from "./agent-row";
import { useAgentList, useVerifyAll } from "./use-agents";

const company = deployments.project.company as { name: string; registry: string; resolver?: string } | undefined;

export function AgentsPanel() {
  const list = useAgentList();
  const { results, run } = useVerifyAll();
  const names = list.status === "done" ? list.agents.filter((a) => "agent" in a).map((a) => a.name) : [];
  const running = Object.values(results).includes("running");

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Agents</h1>
          <p className="mt-3 text-muted-foreground">
            Every name in the <span className="font-mono text-foreground">agent-directory</span> record of{" "}
            <span className="font-mono text-foreground">{company?.name}</span>, checked against the verifier's rules. A
            listed name that fails them stays here, marked as not an agent.
          </p>
        </div>
        <Button
          className="h-10 self-start px-5 md:self-auto"
          disabled={!names.length || running}
          onClick={() => run(names)}
        >
          {running ? "Verifying" : "Verify all endpoints"}
        </Button>
      </section>

      {company && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-1 text-sm md:grid-cols-[auto_auto_auto_auto_1fr]">
          <dt className="text-muted-foreground">Company registry</dt>
          <dd>
            <AddressLink value={company.registry} />
          </dd>
          {company.resolver && (
            <>
              <dt className="text-muted-foreground">Company resolver</dt>
              <dd>
                <AddressLink value={company.resolver} />
              </dd>
            </>
          )}
        </dl>
      )}

      {list.status === "loading" && <p className="animate-pulse text-muted-foreground">Reading the directory</p>}
      {list.status === "error" && (
        <p className="border-l-2 border-fail pl-4 text-fail" role="alert">
          Could not read the directory: {list.message}
        </p>
      )}
      {list.status === "done" && (
        <section>
          <h2 className="border-b border-border pb-2 text-sm text-muted-foreground">
            {list.agents.length} listed, read at block {list.blockNumber.toString()}
          </h2>
          {list.agents.length ? (
            <ul className="divide-y divide-border border-b border-border">
              {list.agents.map((a) => (
                <AgentRow key={a.name} listed={a} proof={results[a.name]} />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-muted-foreground">The directory is empty. Create an agent on the Namespace page.</p>
          )}
        </section>
      )}
    </div>
  );
}
