"use client";

import { useEffect, useState } from "react";
import { publicClient } from "@/lib/chain";
import { type MatrixAccount, type PermissionMatrix, readMatrix } from "@/lib/matrix";
import { type NameTarget, type RegistryEntry, readTarget } from "@/lib/namespace";

export type MatrixState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; target: NameTarget; entry: RegistryEntry; matrix: PermissionMatrix };

/** Reads the registry entry and the permission matrix for a target. Memoize `accounts` and `keys` at the call site. */
export function useMatrix(
  target: NameTarget | undefined,
  accounts: readonly MatrixAccount[],
  keys: readonly string[],
): MatrixState {
  const [state, setState] = useState<MatrixState>({ status: "idle" });

  useEffect(() => {
    if (!target || accounts.length === 0) {
      setState({ status: "idle" });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    (async () => {
      const entry = await readTarget(publicClient, target);
      const matrix = await readMatrix(publicClient, entry, accounts, keys);
      if (live) setState({ status: "done", target, entry, matrix });
    })().catch((error: Error) => {
      if (live) setState({ status: "error", message: error.message.split("\n")[0] || "unknown error" });
    });
    return () => {
      live = false;
    };
  }, [target, accounts, keys]);

  return state;
}
