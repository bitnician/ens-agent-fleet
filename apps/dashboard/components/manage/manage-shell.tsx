"use client";

import Link from "next/link";
import { AddressLink } from "@/components/hex";
import { Activity } from "@/components/manage/activity";
import { Overview } from "@/components/manage/overview";
import { Permissions } from "@/components/manage/permissions";
import { AgentDirectoryForm } from "@/components/manage/agent-directory-form";
import { CreateAgentForm } from "@/components/manage/create-agent-form";
import { CreateNestedAgent } from "@/components/manage/create-nested-agent";
import { RecordRoleForm } from "@/components/manage/record-role-form";
import { RetireAgentForm } from "@/components/manage/retire-agent-form";
import { RotateEndpointKey } from "@/components/manage/rotate-endpoint-key";
import { SetTextForm } from "@/components/manage/set-text-form";
import { useOverview } from "@/components/manage/use-overview";
import { useOwnerState } from "@/components/manage/use-owner";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ConnectButton } from "@/components/wallet/connect-button";
import { chain, companyName } from "@/lib/chain";
import type { OwnerState } from "@/lib/owner";
import { onSepolia, useWallet, type WalletState } from "@/lib/wallet";

/** The owner console shell: wallet state first, then the read-only namespace views. */
export function ManageShell() {
  const wallet = useWallet();
  const account = wallet.status === "connected" ? wallet.address : undefined;
  const owner = useOwnerState(account);
  const canAct = owner.status === "owner" && onSepolia(wallet);
  const { list, overview } = useOverview();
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

      <ConnectBar wallet={wallet} owner={owner} />
      {disconnected && <NoWallet wallet={wallet} />}
      {owner.status === "view-only" && <ViewOnly />}
      {owner.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          Could not check the company registry: {owner.message}
        </p>
      )}

      <Overview list={list} overview={overview} />

      <Permissions />

      <section className="space-y-4" aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="text-2xl font-extrabold tracking-tight">
          Actions
        </h2>
        {!canAct && (
          <p className="text-sm text-muted-foreground">
            Connect the company owner wallet on {chain.name} to enable actions. Reading stays available.
          </p>
        )}
        <SetTextForm disabled={!canAct} />
        <RotateEndpointKey disabled={!canAct} />
        <AgentDirectoryForm disabled={!canAct} />
        <CreateAgentForm disabled={!canAct} />
        <CreateNestedAgent disabled={!canAct} />
        <RecordRoleForm disabled={!canAct} />
        <RetireAgentForm disabled={!canAct} />
      </section>

      <Activity />
    </div>
  );
}

function ConnectBar({ wallet, owner }: { wallet: WalletState; owner: OwnerState }) {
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
        <Authority owner={owner} />
      </div>
      <div className="sm:col-span-3">
        <ConnectButton />
      </div>
    </section>
  );
}

function Authority({ owner }: { owner: OwnerState }) {
  if (owner.status === "checking") {
    return <p className="mt-2 text-sm font-semibold text-muted-foreground">Checking the company registry…</p>;
  }
  if (owner.status === "owner") {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Badge>Owner</Badge>
        <span className="text-xs font-medium text-muted-foreground">Company root role</span>
      </p>
    );
  }
  if (owner.status === "view-only") {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Badge variant="secondary">View only</Badge>
        <span className="text-xs font-medium text-muted-foreground">No company root role</span>
      </p>
    );
  }
  if (owner.status === "error") {
    return (
      <p className="mt-2 text-sm font-semibold text-destructive" title={owner.message}>
        Could not check
      </p>
    );
  }
  return <p className="mt-2 text-sm font-semibold text-muted-foreground">Connect to check</p>;
}

function ViewOnly() {
  return (
    <section className="surface p-6 sm:p-8">
      <h2 className="text-xl font-extrabold tracking-tight">View only</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        This wallet does not hold the company root role on the registry. You can inspect the namespace, but actions stay
        disabled. Authority is the on-chain role, not the address recorded in the deployments file.
      </p>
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
