import type { ListedAgent, VerifyResult } from "@fleet/sdk";
import Link from "next/link";
import { AddressLink } from "@/components/hex";
import { cn } from "@/lib/utils";

/** What the row says about trust: the full proof if it ran, otherwise whether the name passed the on-chain rules. */
function Status({ listed, proof }: { listed: ListedAgent; proof?: VerifyResult | "running" }) {
  if (proof === "running") return <span className="text-sm text-muted-foreground">Verifying</span>;
  if (proof)
    return (
      <span className="flex flex-col gap-1">
        <span
          className={cn(
            "self-start border px-1.5 font-mono text-xs tracking-[0.15em]",
            proof.ok ? "border-pass text-pass" : "border-fail text-fail",
          )}
        >
          {proof.ok ? "VERIFIED" : "REJECTED"}
        </span>
        {!proof.ok && <span className="font-mono text-xs break-words text-fail">{proof.reason}</span>}
      </span>
    );
  if ("rejected" in listed)
    return <span className="font-mono text-xs break-words text-fail">Not an agent: {listed.rejected}</span>;
  return <span className="text-sm text-muted-foreground">Records valid, endpoint not checked</span>;
}

export function AgentRow({ listed, proof }: { listed: ListedAgent; proof?: VerifyResult | "running" }) {
  const agent = "agent" in listed ? listed.agent : undefined;
  return (
    <li className="grid gap-x-6 gap-y-2 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)] md:items-start">
      <div className="min-w-0">
        <Link
          href={`/agent/?name=${encodeURIComponent(listed.name)}`}
          className="font-mono break-all hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
        >
          {listed.name}
        </Link>
        {agent?.context && <p className="mt-1 text-sm text-muted-foreground">{agent.context}</p>}
      </div>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
        {agent && (
          <>
            <dt className="text-muted-foreground">resolver</dt>
            <dd className="min-w-0">
              <AddressLink value={agent.resolver} />
            </dd>
            <dt className="text-muted-foreground">signer</dt>
            <dd className="min-w-0">
              <AddressLink value={agent.signer.address} />
            </dd>
          </>
        )}
      </dl>
      <Status listed={listed} proof={proof} />
    </li>
  );
}
