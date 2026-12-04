"use client";

import { LogOut, Wallet } from "lucide-react";
import { shorten } from "@/components/hex";
import { Button } from "@/components/ui/button";
import { chain } from "@/lib/chain";
import { connect, disconnect, onSepolia, switchToSepolia, useWallet } from "@/lib/wallet";

/** The header's wallet state: connect, the address, a wrong-chain switch, or a no-wallet hint. */
export function ConnectButton() {
  const wallet = useWallet();

  if (wallet.status === "no-provider") {
    return (
      <a
        href="https://metamask.io/download/"
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Wallet className="size-3.5" aria-hidden />
        Get a wallet
      </a>
    );
  }

  if (wallet.status === "connecting") {
    return (
      <Button size="sm" disabled>
        Connecting…
      </Button>
    );
  }

  if (wallet.status === "connected") {
    if (!onSepolia(wallet)) {
      return (
        <Button size="sm" variant="outline" onClick={() => void switchToSepolia()}>
          Switch to {chain.name}
        </Button>
      );
    }
    return (
      <span className="flex items-center gap-1">
        <span
          className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3 font-mono text-xs font-semibold"
          title={wallet.address}
        >
          <span className="size-2 rounded-full bg-pass" aria-hidden />
          {shorten(wallet.address)}
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Disconnect wallet"
          title="Forget this site; revoke it in your wallet"
          onClick={disconnect}
        >
          <LogOut aria-hidden />
        </Button>
      </span>
    );
  }

  return (
    <span className="flex items-center gap-2">
      <Button size="sm" onClick={() => void connect()}>
        <Wallet aria-hidden />
        Connect wallet
      </Button>
      {wallet.status === "error" && (
        <span className="max-w-40 truncate text-xs text-destructive" role="alert" title={wallet.message}>
          {wallet.message}
        </span>
      )}
    </span>
  );
}
