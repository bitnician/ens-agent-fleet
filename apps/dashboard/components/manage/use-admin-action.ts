// One shared transaction runner for every Phase B action. Wraps lib/admin `sendAdmin` / @fleet/sdk/admin `send`
// (simulate -> estimate -> sign in the injected wallet -> wait for receipt), tracks progress, never updates
// optimistically: callers re-read from chain after `status` becomes "success".
"use client";

import { useCallback, useRef, useState } from "react";
import type { Hash } from "viem";
import { addActivity } from "@/lib/activity";
import {
  type AdminClients,
  adminClients,
  type HumanError,
  humanError,
} from "@/lib/admin";

export type AdminActionStatus = "idle" | "simulating" | "signing" | "pending" | "success" | "error";

export type AdminActionState = {
  status: AdminActionStatus;
  /** Last transaction hash broadcast (set at "pending", kept at "success"). */
  hash?: Hash;
  /** Readable error + raw detail, present at "error". */
  error?: HumanError;
};

/** What a run executes once clients are ready. It sends via `sendAdmin` or a @fleet/sdk/admin function. */
export type AdminExecutor<T> = (clients: AdminClients) => Promise<T>;

/** Session-activity labels recorded on success. */
export type AdminActionMeta = { action?: string; name?: string };

export function useAdminAction() {
  const [state, setState] = useState<AdminActionState>({ status: "idle" });
  const lastSent = useRef<Hash | undefined>(undefined);

  const run = useCallback(async <T,>(executor: AdminExecutor<T>, meta: AdminActionMeta = {}): Promise<T | undefined> => {
    setState({ status: "simulating" });
    lastSent.current = undefined;
    try {
      const clients = adminClients({
        events: {
          onSigning: () => setState((s) => ({ ...s, status: "signing" })),
          onSent: (hash) => {
            lastSent.current = hash;
            setState((s) => ({ ...s, status: "pending", hash }));
          },
        },
      });
      const result = await executor(clients);
      const hash = extractHash(result) ?? lastSent.current;
      setState({ status: "success", hash });
      if (hash && meta.action) {
        addActivity({ hash, action: meta.action, name: meta.name, at: new Date().toISOString() });
      }
      return result;
    } catch (error) {
      setState({ status: "error", error: humanError(error) });
      return undefined;
    }
  }, []);

  const reset = useCallback(() => setState({ status: "idle" }), []);

  return { status: state.status, hash: state.hash, error: state.error, run, reset };
}

/** Pull a tx hash out of a `send`/admin-fn result: `{hash}`, `{hashes}`, a bare hash, or a list of `{hash}`. */
export function extractHash(result: unknown): Hash | undefined {
  if (typeof result === "string" && isHash(result)) return result;
  if (!result || typeof result !== "object") return undefined;
  const r = result as { hash?: unknown; hashes?: unknown };
  if (typeof r.hash === "string" && isHash(r.hash)) return r.hash;
  if (r.hashes) {
    const values = Array.isArray(r.hashes) ? r.hashes : Object.values(r.hashes as Record<string, unknown>);
    for (let i = values.length - 1; i >= 0; i--) {
      const v = values[i];
      if (typeof v === "string" && isHash(v)) return v;
      if (v && typeof v === "object" && typeof (v as { hash?: unknown }).hash === "string") {
        const h = (v as { hash: string }).hash;
        if (isHash(h)) return h;
      }
    }
  }
  return undefined;
}

const isHash = (value: string): value is Hash => /^0x[0-9a-fA-F]{64}$/.test(value);
