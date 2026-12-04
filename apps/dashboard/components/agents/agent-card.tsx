import type { ListedAgent, VerifyResult } from "@fleet/sdk";
import Link from "next/link";
import { AgentAvatar } from "@/components/agent-avatar";
import { EnsName } from "@/components/ens-name";
import { AddressLink } from "@/components/hex";
import { type Status, StatusPill } from "@/components/status-pill";

/** The full proof's verdict if it ran; a name that failed the on-chain rules is rejected without one. */
function statusOf(listed: ListedAgent, proof?: VerifyResult | "running"): { status: Status; reason?: string } {
  if (proof === "running") return { status: "running" };
  if (proof) return proof.ok ? { status: "verified" } : { status: "rejected", reason: proof.reason };
  if ("rejected" in listed) return { status: "rejected", reason: `Not an agent: ${listed.rejected}` };
  return { status: "unchecked" };
}

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

export function AgentCard({ listed, proof }: { listed: ListedAgent; proof?: VerifyResult | "running" }) {
  const agent = "agent" in listed ? listed.agent : undefined;
  const { status, reason } = statusOf(listed, proof);
  return (
    <li className="surface flex flex-col p-6">
      <div className="flex items-start gap-4">
        <AgentAvatar name={listed.name} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-extrabold tracking-tight">
            <Link
              href={`/agent/?name=${encodeURIComponent(listed.name)}`}
              className="rounded hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <EnsName name={listed.name} />
            </Link>
          </h2>
          {agent?.context && <p className="mt-0.5 text-sm text-muted-foreground">{agent.context}</p>}
        </div>
        <StatusPill status={status} />
      </div>
      {reason && (
        <p className="mt-4 rounded-xl bg-fail/10 px-3 py-2 font-mono text-xs break-words text-[#b42318]">{reason}</p>
      )}
      {agent && (
        <dl className="mt-5 grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-y-2.5 border-t border-border pt-5 text-sm">
          <dt className="font-semibold text-muted-foreground">Resolver</dt>
          <dd>
            <AddressLink value={agent.resolver} />
          </dd>
          <dt className="font-semibold text-muted-foreground">Signer key</dt>
          <dd>
            <AddressLink value={agent.signer.address} />
          </dd>
          <dt className="font-semibold text-muted-foreground">Endpoint</dt>
          <dd className="truncate font-mono text-[0.85em]" title={agent.endpoint ?? undefined}>
            {agent.endpoint ? host(agent.endpoint) : <span className="font-sans text-muted-foreground">Not set</span>}
          </dd>
        </dl>
      )}
    </li>
  );
}
