"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { publicClient } from "@/lib/chain";
import { isCompanyOwner, type OwnerState } from "@/lib/owner";

/** Re-checks the company root role whenever the connected account changes. */
export function useOwnerState(account: Address | undefined): OwnerState {
  const [state, setState] = useState<OwnerState>({ status: "idle" });

  useEffect(() => {
    if (!account) {
      setState({ status: "idle" });
      return;
    }
    let live = true;
    setState({ status: "checking" });
    isCompanyOwner(publicClient, account).then(
      (ok) => {
        if (live) setState({ status: ok ? "owner" : "view-only" });
      },
      (error: Error) => {
        if (live) setState({ status: "error", message: error.message.split("\n")[0] || "unknown error" });
      },
    );
    return () => {
      live = false;
    };
  }, [account]);

  return state;
}
