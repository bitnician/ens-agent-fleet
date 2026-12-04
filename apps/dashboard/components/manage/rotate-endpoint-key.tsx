// Rotate an agent's endpoint key: one multicall revoking old SET_TEXT + granting new SET_TEXT on
// agent-endpoint[mcp], with typed confirmation, re-reading the permission matrix afterward.
"use client";

import { TEXT_KEYS } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { type Address, getAddress, isAddress, zeroAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Input } from "@/components/ui/input";
import { rotateEndpointKey } from "@/lib/admin";
import { publicClient } from "@/lib/chain";
import { readMatrix, type PermissionMatrix } from "@/lib/matrix";
import { readTarget, type RegistryEntry, toTarget } from "@/lib/namespace";
import { hasRole, ROLE_OFFSETS } from "@/lib/roles";
import { useWallet } from "@/lib/wallet";

const KEY = TEXT_KEYS.ENDPOINT_MCP;

export function RotateEndpointKey({ disabled, defaultName }: { disabled: boolean; defaultName?: string }) {
  const wallet = useWallet();
  const [name, setName] = useState(defaultName ?? "");
  const [oldKey, setOldKey] = useState("");
  const [newKey, setNewKey] = useState("");
  const [entry, setEntry] = useState<RegistryEntry | null>(null);
  const [after, setAfter] = useState<{ oldKey: PermissionMatrix | null; newKey: PermissionMatrix | null } | null>(null);
  const action = useAdminAction();

  const nameTrimmed = name.trim();
  const validName = (() => {
    try {
      return nameTrimmed.length > 0 && toTarget(nameTrimmed).kind === "agent";
    } catch {
      return false;
    }
  })();
  const oldOk = isAddress(oldKey.trim(), { strict: false });
  const newOk = isAddress(newKey.trim(), { strict: false });
  const sameKey = oldOk && newOk && getAddress(oldKey.trim()) === getAddress(newKey.trim());
  const account = wallet.status === "connected" ? wallet.address : undefined;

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
    const accounts = [
      { address: account, label: "connected wallet" },
      { address: getAddress(oldKey.trim()), label: "old endpoint key" },
      { address: getAddress(newKey.trim()), label: "new endpoint key" },
    ];
    const target = toTarget(nameTrimmed);
    const base = { name: target.name, label: target.label, registry, resolver, subregistry: zeroAddress };
    const [oldMatrix, newMatrix] = await Promise.all([
      readMatrix(publicClient, base, [accounts[1]!], [KEY]),
      readMatrix(publicClient, base, [accounts[2]!], [KEY]),
    ]);
    setAfter({ oldKey: oldMatrix, newKey: newMatrix });
  }

  async function confirm() {
    if (!entry) return;
    const target = toTarget(nameTrimmed);
    const result = await action.run(
      (clients) =>
        rotateEndpointKey(clients, {
          resolver: entry.resolver,
          oldKey: getAddress(oldKey.trim()),
          newKey: getAddress(newKey.trim()),
          registry: entry.registry,
        }),
      { action: "rotate endpoint key", name: target.name },
    );
    if (result) await reread(result.resolver, entry.registry); // re-read after the receipt
  }

  return (
    <ConfirmTransaction
      contract={{ name: "PermissionedResolver", address: entry?.resolver ?? zeroAddress }}
      functionName="multicall(bytes[])"
      args={[
        { name: "revoke", value: `revokeRoles(textKeyResource(${KEY}), SET_TEXT, ${oldKey.trim() || "oldKey"})` },
        { name: "grant", value: `grantSetterRoles(setText("0x","${KEY}",""), ${newKey.trim() || "newKey"})` },
      ]}
      effect={`One atomic multicall on ${nameTrimmed || "…"}'s resolver: ${oldKey.trim() || "oldKey"} loses SET_TEXT on ${KEY}; ${newKey.trim() || "newKey"} can write only ${KEY}. Nothing else changes.`}
      dangerous
      typedConfirmation={nameTrimmed || undefined}
      typedConfirmationHint={`Type ${nameTrimmed || "the name"} to confirm`}
      disabled={disabled || !validName || !oldOk || !newOk || sameKey || !entry}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Rotate key"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Rotate endpoint key</h3>
        <label className="block">
          <span className="text-xs font-semibold text-muted-foreground">Agent name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="agent-a" className="mt-1" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Old endpoint key</span>
            <Input value={oldKey} onChange={(e) => setOldKey(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">New endpoint key</span>
            <Input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
        </div>
        {sameKey && (
          <p className="text-sm font-medium text-destructive" role="alert">
            Old and new keys are the same address.
          </p>
        )}
        {action.status === "success" && after && (
          <p className="text-sm text-muted-foreground">
            Re-read: old key {setText(after.oldKey)} → new key {setText(after.newKey)} on {KEY}.
          </p>
        )}
      </div>
    </ConfirmTransaction>
  );
}

function setText(matrix: PermissionMatrix | null): string {
  if (!matrix) return "unknown";
  const account = matrix.accounts[0];
  const roles = account?.keyRoles[KEY] ?? 0n;
  return hasRole(roles, ROLE_OFFSETS.SET_TEXT) ? "can write" : "cannot write";
}
