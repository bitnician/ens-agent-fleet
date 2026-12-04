// Activity panel: transactions sent in this browser session (localStorage), with explorer links. No backend.
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { txUrl } from "@/lib/chain";
import { ACTIVITY_EVENT, type ActivityEntry, clearActivity, readActivity } from "@/lib/activity";

export function Activity() {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);

  useEffect(() => {
    const refresh = () => setEntries(readActivity());
    refresh();
    window.addEventListener(ACTIVITY_EVENT, refresh);
    return () => window.removeEventListener(ACTIVITY_EVENT, refresh);
  }, []);

  return (
    <section className="surface space-y-4 p-6 sm:p-8" aria-labelledby="activity-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="activity-heading" className="text-2xl font-extrabold tracking-tight">
          Activity
        </h2>
        {entries.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => clearActivity()}>
            Clear
          </Button>
        )}
      </div>
      <p className="max-w-2xl text-muted-foreground">
        Transactions you sent from this browser, newest first. Stored locally; no backend. The chain is the source of
        truth.
      </p>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No transactions sent in this session yet.</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.hash} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{entry.action}</span>
                <time className="text-xs text-muted-foreground" dateTime={entry.at}>
                  {formatAt(entry.at)}
                </time>
              </div>
              {entry.name && <p className="text-xs text-muted-foreground">{entry.name}</p>}
              <a
                href={txUrl(entry.hash)}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block break-all font-mono text-xs text-primary underline"
              >
                {entry.hash}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function formatAt(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString();
}
