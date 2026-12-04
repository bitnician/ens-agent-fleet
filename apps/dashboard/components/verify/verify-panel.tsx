"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AddressLink } from "@/components/hex";
import { RecordList } from "@/components/record-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deployments } from "@/lib/chain";
import { ruleStates } from "@/lib/rules";
import { cn } from "@/lib/utils";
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
    <div className="space-y-10">
      <section className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Verify an agent</h1>
        <p className="mt-3 text-muted-foreground">
          Reads the name on {deployments.chainId === 11155111 ? "Sepolia" : "chain"} through the ENS Universal Resolver,
          sends the agent's server a fresh challenge, and checks the signature against the key published on ENS. Runs in
          your browser: no wallet, no backend.
        </p>
        <form
          className="mt-6 flex gap-2"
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
            className="h-10 font-mono"
          />
          <Button type="submit" className="h-10 px-5" disabled={state.status === "running"}>
            {state.status === "running" ? "Verifying" : "Verify"}
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.name}
              type="button"
              onClick={() => go(ex.name)}
              className="text-left font-mono text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
            >
              {ex.name}
              {ex.note && <span className="font-sans"> ({ex.note})</span>}
            </button>
          ))}
        </div>
      </section>

      {state.status === "error" && (
        <p className="border-l-2 border-fail pl-4 text-fail" role="alert">
          {state.message}
        </p>
      )}

      {(state.status === "running" || state.status === "done") && (
        <section aria-live="polite" className="space-y-8">
          <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
            <p className="font-mono text-xl break-all sm:text-2xl">{state.name}</p>
            {result && (
              <span
                className={cn(
                  "verdict self-start border-2 px-3 py-1 font-mono text-lg font-medium tracking-[0.2em] sm:self-auto",
                  result.ok ? "border-pass text-pass" : "border-fail text-fail",
                )}
              >
                {result.ok ? "VERIFIED" : "REJECTED"}
              </span>
            )}
          </div>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <ProofTrace key={`${state.name}-${run}-${state.status}`} states={ruleStates(result)} />
            {agent && (
              <div>
                <h2 className="mb-3 text-sm text-muted-foreground">
                  Read from ENS at block {agent.blockNumber.toString()}
                </h2>
                <RecordList
                  rows={[
                    { key: "resolver", value: <AddressLink value={agent.resolver} /> },
                    { key: "agent-signer", value: <AddressLink value={agent.signer.address} /> },
                    { key: "agent-endpoint[mcp]", value: agent.endpoint ?? "" },
                    { key: "agent-context", value: agent.context ?? "" },
                  ]}
                />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
