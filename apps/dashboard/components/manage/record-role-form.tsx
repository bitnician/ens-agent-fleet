// Grant / revoke a record role: choose name + record key + account + SET_TEXT (only). Never grants root, admin,
// UPGRADE, SET_RESOLVER, or SET_SUBREGISTRY. Re-reads the permission matrix afterward. NOT `grantRoles`.
"use client";

import { TEXT_KEYS, textKeyResource } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { type Address, getAddress, isAddress, zeroAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Input } from "@/components/ui/input";
import { grantRecordRole, revokeRecordRole } from "@/lib/admin";
import { publicClient } from "@/lib/chain";
import { readMatrix, type PermissionMatrix } from "@/lib/matrix";
import { readTarget, type RegistryEntry, toTarget } from "@/lib/namespace";
import { hasRole, ROLE_OFFSETS } from "@/lib/roles";
import { useWallet } from "@/lib/wallet";

export function RecordRoleForm({ disabled, defaultName }: { disabled: boolean; defaultName?: string }) {
  const wallet = useWallet();
  const [name, setName] = useState(defaultName ?? "");
  const [key, setKey] = useState<string>(TEXT_KEYS.ENDPOINT_MCP);
  const [accountInput, setAccountInput] = useState("");
  const [entry, setEntry] = useState<RegistryEntry | null>(null);
  const [mode, setMode] = useState<"grant" | "revoke">("grant");
  const [matrixAfter, setMatrixAfter] = useState<PermissionMatrix | null>(null);
  const grantAction = useAdminAction();
  const revokeAction = useAdminAction();
  const action = mode === "grant" ? grantAction : revokeAction;

  const nameTrimmed = name.trim();
  const keyTrimmed = key.trim();
  const validName = (() => {
    try {
      return nameTrimmed.length > 0 && toTarget(nameTrimmed).kind === "agent";
    } catch {
      return false;
    }
  })();
  const accountOk = isAddress(accountInput.trim(), { strict: false });
  const account = accountOk ? (getAddress(accountInput.trim()) as Address) : undefined;
  const keyOk = keyTrimmed.length > 0 && keyTrimmed === key.trim();

  useEffect(() => {
    let live = true;
    if (!validName) {
      setEntry(null);
      return;
    }
    readTarget(publicClient, toTarget(nameTrimmed)).then(
      (e) => live && setEntry(e),
      () => live && setEntry(null),
    );
    return () => {
      live = false;
    };
  }, [nameTrimmed, validName]);

  async function reread(resolver: Address, registry: Address) {
    if (!account) return;
    const target = toTarget(nameTrimmed);
    const matrix = await readMatrix(
      publicClient,
      { name: target.name, label: target.label, registry, resolver, subregistry: zeroAddress },
      [{ address: account, label: "account" }],
      [keyTrimmed],
    );
    setMatrixAfter(matrix);
  }

  async function confirm() {
    if (!entry || !account) return;
    const target = toTarget(nameTrimmed);
    const opts = { resolver: entry.resolver, key: keyTrimmed, account, registry: entry.registry };
    const result =
      mode === "grant"
        ? await grantAction.run((clients) => grantRecordRole(clients, opts), { action: `grant SET_TEXT on ${keyTrimmed}`, name: target.name })
        : await revokeAction.run((clients) => revokeRecordRole(clients, opts), { action: `revoke SET_TEXT on ${keyTrimmed}`, name: target.name });
    if (result) await reread(entry.resolver, entry.registry);
  }

  const effect =
    mode === "grant"
      ? `${account ?? "account"} can write only record key "${keyTrimmed}" on ${nameTrimmed || "…"}'s own resolver. No root, admin, UPGRADE, SET_RESOLVER, or SET_SUBREGISTRY is granted.`
      : `Revoke ${account ?? "account"}'s SET_TEXT on record key "${keyTrimmed}" on ${nameTrimmed || "…"}'s own resolver. Other keys and roles are untouched.`;

  return (
    <ConfirmTransaction
      contract={{ name: "PermissionedResolver", address: entry?.resolver ?? zeroAddress }}
      functionName={mode === "grant" ? 'grantSetterRoles(setText("0x",key,""),account)' : "revokeRoles(textKeyResource(key),SET_TEXT,account)"}
      args={[
        { name: "key", value: keyTrimmed || "—" },
        { name: "resource", value: keyTrimmed ? `textKeyResource(${keyTrimmed}) = 0x${textKeyResource(keyTrimmed).toString(16)}` : "—" },
        { name: "role", value: "SET_TEXT (1<<4)" },
        { name: "account", value: account ?? "—" },
      ]}
      effect={effect}
      dangerous={mode === "revoke"}
      typedConfirmation={mode === "revoke" ? nameTrimmed || undefined : undefined}
      typedConfirmationHint={mode === "revoke" ? `Type ${nameTrimmed || "the name"} to confirm revocation` : undefined}
      disabled={disabled || !validName || !keyOk || !accountOk || !entry}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel={mode === "grant" ? "Grant SET_TEXT" : "Revoke SET_TEXT"}
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Grant / revoke a record role</h3>
        <p className="text-sm text-muted-foreground">
          Only <span className="font-semibold">SET_TEXT on a text key</span> is offered. Root, admin, UPGRADE, SET_RESOLVER
          and SET_SUBREGISTRY are never granted here. <code className="font-mono">grantRoles</code> always reverts on this
          ENSv2 version.
        </p>
        <div className="flex gap-2" role="radiogroup" aria-label="Grant or revoke">
          <button type="button" role="radio" aria-checked={mode === "grant"} onClick={() => setMode("grant")} className={`rounded-full px-3 py-1 text-xs font-semibold ${mode === "grant" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
            Grant
          </button>
          <button type="button" role="radio" aria-checked={mode === "revoke"} onClick={() => setMode("revoke")} className={`rounded-full px-3 py-1 text-xs font-semibold ${mode === "revoke" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>
            Revoke
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="agent-a" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Record key</span>
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="agent-endpoint[mcp]" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Account</span>
            <Input value={accountInput} onChange={(e) => setAccountInput(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
        </div>
        {action.status === "success" && matrixAfter && (
          <p className="text-sm text-muted-foreground">
            Re-read: {matrixAfter.accounts[0]?.address ?? account} {holdsSetText(matrixAfter, keyTrimmed) ? "can write" : "cannot write"}{" "}
            {keyTrimmed}.
          </p>
        )}
      </div>
    </ConfirmTransaction>
  );
}

function holdsSetText(matrix: PermissionMatrix, key: string): boolean {
  const roles = matrix.accounts[0]?.keyRoles[key] ?? 0n;
  return hasRole(roles, ROLE_OFFSETS.SET_TEXT);
}
