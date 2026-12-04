"use client";

import { TEXT_KEYS } from "@fleet/sdk";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { type Address, getAddress, isAddress } from "viem";
import { AddressLink } from "@/components/hex";
import { useMatrix } from "@/components/manage/use-matrix";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { accessSummary, accountLabels, roots, upgraders, writers } from "@/lib/access";
import { company, deploymentAgents } from "@/lib/company";
import type { MatrixAccount, PermissionMatrix } from "@/lib/matrix";
import { type NameTarget, toTarget } from "@/lib/namespace";
import { REGISTRY_ROLE_DEFS, RESOLVER_ROLE_DEFS, type RoleDef, roleChips } from "@/lib/roles";
import { useWallet } from "@/lib/wallet";

const DEFAULT_KEYS = Object.values(TEXT_KEYS);

/** The read-only permission inspector: any name under the company, any account, any record key. */
export function Permissions() {
  const params = useSearchParams();
  const wallet = useWallet();
  const initialName = params.get("name") ?? company.label;
  const [nameInput, setNameInput] = useState(initialName);
  const [accountInput, setAccountInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [active, setActive] = useState({ name: initialName, account: "", keys: "" });

  const parsed = useMemo(() => {
    try {
      return { target: toTarget(active.name) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [active.name]);

  const walletAddress = wallet.status === "connected" ? wallet.address : undefined;
  const customError =
    active.account && !isAddress(active.account, { strict: false }) ? "The account is not an address." : undefined;
  const accounts = useMemo(
    () => knownAccounts(parsed.target, walletAddress, active.account),
    [parsed.target, walletAddress, active.account],
  );
  const keys = useMemo(() => {
    const extra = active.keys.split(/[\s,]+/).filter(Boolean);
    return [...new Set([...DEFAULT_KEYS, ...extra])];
  }, [active.keys]);
  const matrix = useMatrix(parsed.target, accounts, keys);

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActive({ name: nameInput.trim() || company.label, account: accountInput.trim(), keys: keyInput.trim() });
  }

  return (
    <section className="surface space-y-6 p-6 sm:p-8" aria-labelledby="permissions-heading">
      <div>
        <h2 id="permissions-heading" className="text-2xl font-extrabold tracking-tight">
          Permissions
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Every role counter for a name, read from the registry and its resolver at one pinned block. Read-only: this
          shows what the chain allows, not what this wallet can do.
        </p>
      </div>

      <form onSubmit={inspect} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <label htmlFor="perm-name" className="block">
          <span className="text-xs font-semibold text-muted-foreground">Name</span>
          <Input
            id="perm-name"
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            placeholder={`${company.label} or child.agent-a`}
            className="mt-1"
          />
        </label>
        <label htmlFor="perm-account" className="block">
          <span className="text-xs font-semibold text-muted-foreground">Account (optional)</span>
          <Input
            id="perm-account"
            value={accountInput}
            onChange={(event) => setAccountInput(event.target.value)}
            placeholder="0x…"
            className="mt-1"
          />
        </label>
        <label htmlFor="perm-keys" className="block">
          <span className="text-xs font-semibold text-muted-foreground">Extra keys (optional)</span>
          <Input
            id="perm-keys"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            placeholder="agent-endpoint[mcp]"
            className="mt-1"
          />
        </label>
        <Button type="submit">Inspect</Button>
      </form>

      {parsed.error && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {parsed.error}
        </p>
      )}
      {customError && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {customError}
        </p>
      )}
      {matrix.status === "loading" && <p className="text-sm text-muted-foreground">Reading the permission matrix…</p>}
      {matrix.status === "error" && (
        <p className="rounded-2xl bg-fail/10 px-5 py-4 font-medium text-[#b42318]" role="alert">
          Could not read the permissions: {matrix.message}
        </p>
      )}
      {matrix.status === "done" && <MatrixView matrix={matrix.matrix} keys={keys} entry={matrix.entry} />}
    </section>
  );
}

function MatrixView({
  matrix,
  keys,
  entry,
}: {
  matrix: PermissionMatrix;
  keys: string[];
  entry: { registry: Address; resolver: Address; subregistry: Address };
}) {
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-y-2 text-sm">
        <dt className="font-semibold text-muted-foreground">Registry</dt>
        <dd>
          <AddressLink value={entry.registry} />
        </dd>
        <dt className="font-semibold text-muted-foreground">Resolver</dt>
        <dd>
          <AddressLink value={entry.resolver} />
        </dd>
        <dt className="font-semibold text-muted-foreground">Subregistry</dt>
        <dd>
          <AddressLink value={entry.subregistry} />
        </dd>
        <dt className="font-semibold text-muted-foreground">Block</dt>
        <dd className="font-mono tabular-nums">{matrix.blockNumber.toString()}</dd>
      </dl>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Account</TableHead>
              <TableHead>Registry root</TableHead>
              <TableHead>Resolver root</TableHead>
              {keys.map((key) => (
                <TableHead key={key}>{key}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {matrix.accounts.map((account) => (
              <TableRow key={account.address}>
                <TableCell className="min-w-48">
                  <p className="font-semibold">{account.label}</p>
                  <AddressLink value={account.address} />
                </TableCell>
                <TableCell>
                  <RoleCell roles={account.registryRoles} defs={REGISTRY_ROLE_DEFS} />
                </TableCell>
                <TableCell>
                  <RoleCell roles={account.resolverRoles} defs={RESOLVER_ROLE_DEFS} />
                </TableCell>
                {keys.map((key) => (
                  <TableCell key={key}>
                    <RoleCell roles={account.keyRoles[key] ?? 0n} defs={RESOLVER_ROLE_DEFS} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <EffectiveAccess matrix={matrix} keys={keys} />
    </div>
  );
}

function RoleCell({ roles, defs }: { roles: bigint; defs: readonly RoleDef[] }) {
  const chips = roleChips(roles, defs);
  if (!chips.length) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {chips.map((chip) => (
        <Badge
          key={`${chip.admin ? "admin" : "role"}-${chip.name}`}
          variant={chip.admin ? "outline" : "secondary"}
          title={chip.hint}
        >
          {chip.admin ? "admin " : ""}
          {chip.name} ×{chip.count}
        </Badge>
      ))}
    </span>
  );
}

function EffectiveAccess({ matrix, keys }: { matrix: PermissionMatrix; keys: string[] }) {
  const { accounts } = matrix;
  const rootHolders = roots(accounts);
  return (
    <div className="space-y-3">
      <h3 className="text-xl font-extrabold tracking-tight">Effective access</h3>
      <ul className="space-y-1 text-sm">
        <li>
          <span className="font-semibold">Registry root:</span> {accountLabels(rootHolders.registry)}
        </li>
        <li>
          <span className="font-semibold">Resolver root:</span> {accountLabels(rootHolders.resolver)}
        </li>
        <li>
          <span className="font-semibold">Can upgrade:</span> {accountLabels(upgraders(accounts))}
        </li>
        {keys.map((key) => {
          const holders = writers(accounts, key);
          return (
            <li key={key}>
              <span className="font-semibold">{key}:</span>{" "}
              {holders.length ? `${accountLabels(holders)} can write` : "nobody holds SET_TEXT"}
            </li>
          );
        })}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        {accounts.map((account) => (
          <div key={account.address} className="rounded-xl border border-border p-4">
            <p className="text-sm font-semibold">{account.label}</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
              {accessSummary(account).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function knownAccounts(target: NameTarget | undefined, wallet: Address | undefined, custom: string): MatrixAccount[] {
  const list: MatrixAccount[] = [];
  const seen = new Set<string>();
  const add = (address: Address | undefined, label: string) => {
    if (!address) return;
    const key = address.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ address, label });
  };
  add(company.owner, "company owner");
  add(wallet, "connected wallet");
  if (target?.kind === "agent") {
    const agent = deploymentAgents[target.label];
    add(agent?.endpointKey, "endpoint key");
    add(agent?.identity, "identity key");
  }
  if (custom && isAddress(custom, { strict: false })) add(getAddress(custom), "entered account");
  return list;
}
