"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { EnsName } from "@/components/ens-name";
import { AddressLink } from "@/components/hex";
import { RecordList } from "@/components/record-list";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deployments } from "@/lib/chain";
import { ruleStates } from "@/lib/rules";
import { ProofTrace } from "./proof-trace";
import { useVerify } from "./use-verify";

type Agents = Record<string, { name: string; retired?: boolean }>;
const live = Object.values((deployments.project.agents ?? {}) as Agents).filter((a) => !a.retired);
const EXAMPLES = [
  ...live.map((a) => ({ name: a.name, note: "" })),
  ...(live[0] ? [{ name: `evil.${live[0].name}`, note: "inherits a resolver" }] : []),
];

export function VerifyPanel() {
  const router = useRouter();
  const path = usePathname();
  const name = useSearchParams().get("name")?.trim() ?? "";
  const [draft, setDraft] = useState(name);
  const [run, setRun] = useState(0);
  const state = useVerify(name, run);

  const go = (next: string) => {
    setDraft(next);
    if (next === name) setRun((r) => r + 1);
    else router.push(next ? `${path}?name=${encodeURIComponent(next)}` : path);
  };
  const result = state.status === "done" ? state.result : undefined;
  const agent = result?.agent;

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Verify an agent</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Type an agent's name. We read its records on {deployments.chainId === 11155111 ? "Sepolia" : "chain"}, send
          its server a fresh challenge and check the signature against the key published on ENS. All in your browser: no
          wallet, no backend.
        </p>
        <div className="surface mt-8 p-3 sm:p-4">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              go(draft.trim());
            }}
          >
            <Input
              aria-label="Agent name"
              placeholder="agent-a.agentfleet.eth"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              autoCapitalize="none"
              className="h-14 rounded-2xl border-transparent bg-muted px-5 font-mono text-base md:text-base"
            />
            <Button
              type="submit"
              className="h-14 rounded-2xl px-8 text-base font-bold"
              disabled={state.status === "running"}
            >
              {state.status === "running" ? "Verifying" : "Verify"}
            </Button>
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-2 px-1 text-sm">
            <span className="mr-1 font-semibold text-muted-foreground">Try</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.name}
                type="button"
                onClick={() => go(ex.name)}
                className="rounded-full border border-border px-3 py-1 text-left font-medium transition-colors hover:border-primary/40 hover:bg-secondary hover:text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {ex.name}
                {ex.note && <span className="text-muted-foreground"> ({ex.note})</span>}
              </button>
            ))}
          </div>
        </div>
      </section>

      {state.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          {state.message}
        </p>
      )}

      {(state.status === "running" || state.status === "done") && (
        <section aria-live="polite" className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
              <AgentAvatar name={state.name} size="lg" className="max-sm:size-14 max-sm:rounded-2xl max-sm:text-xl" />
              <div className="min-w-0 flex-1 basis-48">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                  <EnsName name={state.name} />
                </h2>
                {agent?.context && <p className="mt-1 text-muted-foreground">{agent.context}</p>}
              </div>
              <div className="self-start">
                <StatusPill status={result ? (result.ok ? "verified" : "rejected") : "running"} size="lg" />
              </div>
            </div>
            {agent && (
              <div className="mt-8 border-t border-border pt-6">
                <RecordList
                  rows={[
                    { key: "Resolver", value: <AddressLink value={agent.resolver} /> },
                    { key: "Signer key", value: <AddressLink value={agent.signer.address} /> },
                    { key: "MCP endpoint", value: agent.endpoint ?? "" },
                  ]}
                />
                <p className="mt-6 text-xs text-muted-foreground">
                  Read from ENS at block {agent.blockNumber.toString()}
                </p>
              </div>
            )}
          </div>
          <div className="surface p-6 sm:p-8">
            <h2 className="mb-6 text-lg font-bold">Checks</h2>
            <ProofTrace key={`${state.name}-${run}-${state.status}`} states={ruleStates(result)} />
          </div>
        </section>
      )}
    </div>
  );
}
