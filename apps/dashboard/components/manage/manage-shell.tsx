"use client";

import Link from "next/link";
import { AddressLink } from "@/components/hex";
import { buttonVariants } from "@/components/ui/button";
import { ConnectButton } from "@/components/wallet/connect-button";
import { chain, companyName } from "@/lib/chain";
import { onSepolia, useWallet, type WalletState } from "@/lib/wallet";

/** The owner console shell: wallet state first, then the read-only namespace views. */
export function ManageShell() {
  const wallet = useWallet();
  const disconnected =
    wallet.status === "detecting" ||
    wallet.status === "disconnected" ||
    wallet.status === "no-provider" ||
    wallet.status === "error";

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Manage</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          The owner console for <span className="font-semibold text-foreground">{companyName}</span>. Connect the wallet
          that holds the company root role to act. Reading is public: the wallet never gates data.
        </p>
      </section>

      <ConnectBar wallet={wallet} />
      {disconnected && <NoWallet wallet={wallet} />}
    </div>
  );
}

function ConnectBar({ wallet }: { wallet: WalletState }) {
  const connected = wallet.status === "connected";
  return (
    <section className="surface grid gap-6 p-6 sm:grid-cols-3 sm:p-8" aria-label="Wallet, network and authority">
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Wallet</p>
        <div className="mt-2 text-sm font-semibold">
          {connected ? (
            <AddressLink value={wallet.address} />
          ) : (
            <span className="text-muted-foreground">Not connected</span>
          )}
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Network</p>
        <p className="mt-2 text-sm font-semibold">{connected && !onSepolia(wallet) ? "Wrong network" : chain.name}</p>
        {connected && !onSepolia(wallet) && (
          <p className="mt-1 text-xs text-destructive">Switch to {chain.name} to send transactions.</p>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Authority</p>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">Connect to check</p>
      </div>
      <div className="sm:col-span-3">
        <ConnectButton />
      </div>
    </section>
  );
}

function NoWallet({ wallet }: { wallet: WalletState }) {
  return (
    <section className="surface p-6 sm:p-8">
      <h2 className="text-xl font-extrabold tracking-tight">Connect the company wallet to act</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        {wallet.status === "no-provider"
          ? "No injected wallet was found in this browser. Install MetaMask or another EIP-1193 wallet, then reload."
          : wallet.status === "error"
            ? `The wallet could not connect: ${wallet.message}`
            : "This console is for the company owner. Connect the wallet that holds the company root role on the registry. The public pages keep working without a wallet."}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/agents" className={buttonVariants({ variant: "outline" })}>
          Browse agents
        </Link>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Verify a name
        </Link>
      </div>
      <p className="mt-5 text-xs text-muted-foreground">
        Authority is checked on chain: <span className="font-mono">hasRoles(0, COMPANY_REGISTRY_ROOT, account)</span> on
        the company registry. No address is hard-coded.
      </p>
    </section>
  );
}
