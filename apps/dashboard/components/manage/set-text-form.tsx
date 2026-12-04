// Set a text record on a name's own resolver: generic owner action setAgentText(resolver, name, key, value).
// agent-endpoint[mcp] must be https; agent-signer must be ERC-7930; empty string clears. Re-reads after the receipt.
"use client";

import { TEXT_KEYS } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { type Address, isAddress } from "viem";
import type { RegistryEntry } from "@/lib/namespace";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Input } from "@/components/ui/input";
import { publicClient } from "@/lib/chain";
import { setAgentSigner, setAgentText, validateTextRecord } from "@/lib/admin";
import { toTarget, readTarget } from "@/lib/namespace";

const KEY_SUGGESTIONS = Object.values(TEXT_KEYS);

export function SetTextForm({ disabled, defaultName }: { disabled: boolean; defaultName?: string }) {
  const [name, setName] = useState(defaultName ?? "");
  const [key, setKey] = useState<string>(TEXT_KEYS.ENDPOINT_MCP);
  const [value, setValue] = useState("");
  const [lastWritten, setLastWritten] = useState<{ key: string; value: string } | null>(null);
  const [entry, setEntry] = useState<RegistryEntry | null>(null);
  const action = useAdminAction();

  const nameTrimmed = name.trim();
  const validName = (() => {
    try {
      toTarget(nameTrimmed);
      return nameTrimmed.length > 0;
    } catch {
      return false;
    }
  })();
  const isSigner = key === TEXT_KEYS.SIGNER;
  let formError: string | undefined;
  if (isSigner) {
    // setAgentSigner takes a plain EVM address and encodes it as ERC-7930; empty clears.
    if (!(value.trim() === "" || isAddress(value.trim(), { strict: false }))) formError = "agent-signer must be an EVM address (encoded as ERC-7930) or empty";
  } else {
    try {
      validateTextRecord(key, value);
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    }
  }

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

  async function confirm() {
    if (!entry) return;
    const target = toTarget(nameTrimmed);
    const trimmedValue = value.trim();
    if (isSigner) {
      // setAgentSigner(name, address): encode a plain EVM address as ERC-7930; empty clears.
      const address = trimmedValue === "" ? "" : (trimmedValue as Address);
      const result = await action.run(
        (clients) => setAgentSigner(clients, target.name, address, { registry: entry.registry, resolver: entry.resolver }),
        { action: "rotate agent-signer", name: target.name },
      );
      if (result) setLastWritten({ key, value: result.value });
    } else {
      const result = await action.run(
        (clients) => setAgentText(clients, entry.resolver, target.name, key, value, { registry: entry.registry }),
        { action: `set ${key}`, name: target.name },
      );
      if (result) setLastWritten({ key, value: result.value });
    }
  }

  return (
    <ConfirmTransaction
      contract={{ name: "PermissionedResolver", address: entry?.resolver ?? "0x0000000000000000000000000000000000000000" }}
      functionName="setText(bytes,string,string)"
      args={[
        { name: "name", value: nameTrimmed ? targetName(nameTrimmed) : "—" },
        { name: "key", value: key },
        { name: "value", value: value === "" ? "(empty — clears)" : value },
      ]}
      effect={`Set record "${key}" on ${nameTrimmed || "…"}'s own resolver. ${value === "" ? "Empty value clears the record." : ""}`.trim()}
      disabled={disabled || !validName || !!formError || key.length === 0 || !entry}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Sign setText"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Set a text record</h3>
        <label className="block">
          <span className="text-xs font-semibold text-muted-foreground">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="agent-a" className="mt-1" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Record key</span>
            <Input value={key} onChange={(e) => setKey(e.target.value)} list="key-suggestions" className="mt-1" />
            <datalist id="key-suggestions">
              {KEY_SUGGESTIONS.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">
              {isSigner ? "Address (empty clears)" : "Value (empty clears)"}
            </span>
            <Input value={value} onChange={(e) => setValue(e.target.value)} className="mt-1" />
          </label>
        </div>
        {formError && (
          <p className="text-sm font-medium text-destructive" role="alert">
            {formError}
          </p>
        )}
        {action.status === "success" && lastWritten && (
          <p className="text-sm text-muted-foreground">
            Re-read on chain: <span className="font-mono">{lastWritten.key}</span> ={" "}
            <span className="font-mono break-all">{lastWritten.value === "" ? "(empty)" : lastWritten.value}</span>
          </p>
        )}
      </div>
    </ConfirmTransaction>
  );
}

function targetName(input: string): string {
  try {
    return toTarget(input).name;
  } catch {
    return input;
  }
}
