"use client";

import { MemoryNonceStore, type VerifyResult, verifyAgent } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { publicClient } from "@/lib/chain";

// One nonce store per browser session: a replayed signature is caught across verifications.
const nonceStore = new MemoryNonceStore();

export type VerifyState =
  | { status: "idle" }
  | { status: "running"; name: string }
  | { status: "done"; name: string; result: VerifyResult }
  | { status: "error"; name: string; message: string };

/** Runs verifyAgent for `name` (from the URL) each time it or `run` changes. */
export function useVerify(name: string, run: number): VerifyState {
  const [state, setState] = useState<VerifyState>({ status: "idle" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `run` re-runs the same name on demand.
  useEffect(() => {
    if (!name) return setState({ status: "idle" });
    let live = true;
    setState({ status: "running", name });
    verifyAgent(publicClient, name, { audience: window.location.origin, nonceStore }).then(
      (result) => live && setState({ status: "done", name, result }),
      (e: Error) => {
        const message = /normaliz|disallowed|invalid label/i.test(e.message)
          ? "Not a valid ENS name."
          : `Could not read the chain: ${e.message.split("\n")[0]}`;
        if (live) setState({ status: "error", name, message });
      },
    );
    return () => {
      live = false;
    };
  }, [name, run]);
  return state;
}
