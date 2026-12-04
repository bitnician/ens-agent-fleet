"use client";

import Link from "next/link";
import { AgentAvatar } from "@/components/agent-avatar";
import type { AgentList } from "@/components/agents/use-agents";
import { EnsName } from "@/components/ens-name";
import { AddressLink } from "@/components/hex";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { company, deploymentAgents } from "@/lib/company";
import { labelFromName } from "@/lib/namespace";
import { cn } from "@/lib/utils";
import type { OverviewState } from "./use-overview";

type Row = {
  name: string;
  label: string;
  listed: boolean;
  reason?: string;
  resolver?: string;
  endpointKey?: string;
  identity?: string;
  retired: boolean;
};

/** The company card, the one-resolver check and every name in `agent-directory`. Read-only and public. */
export function Overview({ list, overview }: { list: AgentList; overview: OverviewState }) {
  const rows = buildRows(list, overview);
  const checked = rows.filter((row) => row.listed).length;
  const rejected = rows.length - checked;

  return (
    <section className="space-y-6" aria-labelledby="overview-heading">
      <div>
        <h2 id="overview-heading" className="text-2xl font-extrabold tracking-tight">
          Overview
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          The company's registry, resolver and every name in its directory. Resolver entries are read from the registry,
          not inferred from the directory.
        </p>
      </div>

      <CompanyCard list={list} />

      {list.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          Could not read the directory: {list.message}
        </p>
      )}

      {overview.status === "done" && (
        <p
          className={cn(
            "rounded-2xl px-5 py-4 text-sm font-medium",
            overview.invariant.ok ? "bg-pass/10 text-[#087443]" : "bg-fail/10 text-[#b42318]",
          )}
          role={overview.invariant.ok ? "status" : "alert"}
        >
          {overview.invariant.ok
            ? `One resolver per name: ${overview.invariant.resolvers.size} checked, all distinct.${rejected ? ` ${rejected} rejected name${rejected === 1 ? "" : "s"} not checked.` : ""}`
            : `Resolver invariant broken: ${overview.invariant.reason}`}
        </p>
      )}
      {overview.status === "loading" && <p className="text-sm text-muted-foreground">Checking registry entries…</p>}
      {overview.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          Could not read the registry entries: {overview.message}
        </p>
      )}

      <div>
        <h3 className="text-xl font-extrabold tracking-tight">Agents</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {checked} listed{rejected ? `, ${rejected} rejected` : ""}. The endpoint key and identity are the accounts the
          permissions matrix inspects.
        </p>
      </div>

      {list.status === "loading" && (
        <ul className="grid gap-4 md:grid-cols-2" aria-hidden>
          {[0, 1].map((i) => (
            <li key={i} className="surface h-40 animate-pulse" />
          ))}
        </ul>
      )}

      {list.status === "done" && rows.length === 0 && (
        <p className="surface p-6 text-muted-foreground">No agents in the directory yet.</p>
      )}

      {rows.length > 0 && (
        <>
          <ul className="grid gap-4 md:hidden">
            {rows.map((row) => (
              <AgentCard key={row.name} row={row} />
            ))}
          </ul>
          <div className="surface hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Resolver</TableHead>
                  <TableHead>Endpoint key</TableHead>
                  <TableHead>Identity</TableHead>
                  <TableHead>
                    <span className="sr-only">Permissions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.name}>
                    <TableCell className="font-semibold">
                      <EnsName name={row.name} />
                      {row.reason && <p className="mt-0.5 text-xs font-normal text-muted-foreground">{row.reason}</p>}
                    </TableCell>
                    <TableCell>
                      <Status row={row} />
                    </TableCell>
                    <TableCell>{row.resolver ? <AddressLink value={row.resolver} /> : "—"}</TableCell>
                    <TableCell>{row.endpointKey ? <AddressLink value={row.endpointKey} /> : "—"}</TableCell>
                    <TableCell>{row.identity ? <AddressLink value={row.identity} /> : "—"}</TableCell>
                    <TableCell>
                      <Link
                        href={`/manage?name=${encodeURIComponent(row.label)}`}
                        className="text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        Inspect
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

function CompanyCard({ list }: { list: AgentList }) {
  return (
    <section className="surface flex flex-col gap-6 p-6 sm:p-8 md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <AgentAvatar name={company.name} />
        <div className="min-w-0">
          <h3 className="text-xl font-extrabold tracking-tight">
            <EnsName name={company.name} />
          </h3>
          <p className="text-sm text-muted-foreground">
            {list.status === "done"
              ? `${list.agents.length} names in agent-directory, read at block ${list.blockNumber}`
              : "Reading the directory"}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-y-2 text-sm">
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
        {company.owner && (
          <>
            <dt className="font-semibold text-muted-foreground">Owner</dt>
            <dd>
              <AddressLink value={company.owner} />
            </dd>
          </>
        )}
      </dl>
      <Link href="/agents" className={buttonVariants({ variant: "outline" })}>
        Public agents page
      </Link>
    </section>
  );
}

function AgentCard({ row }: { row: Row }) {
  return (
    <li className="surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">
            <EnsName name={row.name} />
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{row.listed ? "In the directory" : row.reason}</p>
        </div>
        <Status row={row} />
      </div>
      <dl className="mt-4 grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-y-2 text-sm">
        <dt className="font-semibold text-muted-foreground">Resolver</dt>
        <dd>{row.resolver ? <AddressLink value={row.resolver} /> : "—"}</dd>
        <dt className="font-semibold text-muted-foreground">Endpoint key</dt>
        <dd>{row.endpointKey ? <AddressLink value={row.endpointKey} /> : "—"}</dd>
        <dt className="font-semibold text-muted-foreground">Identity</dt>
        <dd>{row.identity ? <AddressLink value={row.identity} /> : "—"}</dd>
      </dl>
      <Link
        href={`/manage?name=${encodeURIComponent(row.label)}`}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4")}
      >
        Inspect permissions
      </Link>
    </li>
  );
}

function Status({ row }: { row: Row }) {
  if (!row.listed) {
    return (
      <Badge variant="destructive" title={row.reason}>
        Rejected
      </Badge>
    );
  }
  if (row.retired) {
    return <Badge variant="outline">Retired</Badge>;
  }
  return <Badge variant="secondary">Listed</Badge>;
}

function buildRows(list: AgentList, overview: OverviewState): Row[] {
  if (list.status !== "done") return [];
  return list.agents.map((listed) => {
    const label = safeLabel(listed.name);
    const deployment = deploymentAgents[label];
    const entry = overview.status === "done" ? overview.entries.get(listed.name) : undefined;
    const resolved = "agent" in listed ? listed.agent : undefined;
    return {
      name: listed.name,
      label,
      listed: Boolean(resolved),
      reason: "rejected" in listed ? listed.rejected : undefined,
      resolver: entry?.resolver ?? resolved?.resolver,
      endpointKey: deployment?.endpointKey,
      identity: resolved?.signer.address ?? deployment?.identity,
      retired: deployment?.retired ?? false,
    };
  });
}

function safeLabel(name: string): string {
  try {
    return labelFromName(name);
  } catch {
    return name;
  }
}
