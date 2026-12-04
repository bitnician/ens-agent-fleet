// ConfirmTransaction: nothing is signed silently. Shows the exact contract, function, args and plain-language
// effect before signing; dangerous actions require a typed confirmation; after success shows the tx hash + explorer
// link; readable error with raw detail behind a <details> toggle. Wire it to useAdminAction.
"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import type { Address, Hash } from "viem";
import { AddressLink } from "@/components/hex";
import type { AdminActionStatus } from "@/components/manage/use-admin-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HumanError } from "@/lib/admin";
import { txUrl } from "@/lib/chain";

/** One named argument shown verbatim before signing. */
export type ConfirmArg = { name: string; value: string };

/** Typed confirmation: nothing required, or `typed` must equal `required` (trimmed). Pure; tested. */
export function confirmationSatisfied(typed: string, required?: string): boolean {
  if (!required) return true;
  return typed.trim() === required;
}

export type ConfirmTransactionProps = {
  /** Contract being called. */
  contract: { name: string; address: Address };
  /** Function name, shown verbatim. */
  functionName: string;
  /** Arguments, shown verbatim. */
  args: readonly ConfirmArg[];
  /** Plain-language effect, e.g. "agent-a can now write only agent-endpoint[mcp] on its own resolver." */
  effect: string;
  /** Sends the transaction (calls useAdminAction.run). */
  onConfirm: () => void;
  /** Disabled regardless of confirmation (e.g. not owner / not on Sepolia / form invalid). */
  disabled?: boolean;
  /** Dangerous actions: destructive styling. Pair with `typedConfirmation`. */
  dangerous?: boolean;
  /** Phrase the user must type to enable confirm (e.g. the name). */
  typedConfirmation?: string;
  /** Phrase hint shown above the input. */
  typedConfirmationHint?: string;
  confirmLabel?: string;
  /** Runner state. */
  status?: AdminActionStatus;
  hash?: Hash;
  error?: HumanError;
  /** Action-specific form fields rendered above the confirmation. */
  children?: ReactNode;
};

const BUSY: readonly AdminActionStatus[] = ["simulating", "signing", "pending"];

export function ConfirmTransaction({
  contract,
  functionName,
  args,
  effect,
  onConfirm,
  disabled = false,
  dangerous = false,
  typedConfirmation,
  typedConfirmationHint,
  confirmLabel = "Confirm and sign",
  status = "idle",
  hash,
  error,
  children,
}: ConfirmTransactionProps) {
  const [typed, setTyped] = useState("");
  const required = typedConfirmation;
  const busy = BUSY.includes(status);
  const satisfied = confirmationSatisfied(typed, required);

  return (
    <div className={`rounded-xl border p-4 ${dangerous ? "border-destructive/40 bg-destructive/5" : "border-border"}`}>
      {children}

      <dl className="mt-3 space-y-1 text-sm">
        <Row label="Contract">
          <span className="font-semibold">{contract.name}</span> <AddressLink value={contract.address} />
        </Row>
        <Row label="Function">
          <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{functionName}</code>
        </Row>
        {args.length > 0 && (
          <Row label="Arguments">
            <ul className="space-y-1">
              {args.map((arg) => (
                <li key={arg.name} className="break-all">
                  <span className="font-mono text-xs text-muted-foreground">{arg.name}: </span>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{arg.value}</code>
                </li>
              ))}
            </ul>
          </Row>
        )}
      </dl>

      <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm">
        <span className="font-semibold">Effect: </span>
        {effect}
      </p>

      {dangerous && (
        <p className="mt-2 text-sm font-medium text-destructive" role="note">
          Dangerous action. Re-read the chain afterward; this cannot be assumed reversible.
        </p>
      )}

      {required && (
        <label htmlFor="typed-confirm" className="mt-3 block">
          <span className="text-xs font-semibold text-muted-foreground">
            {typedConfirmationHint ?? `Type ${required} to confirm`}
          </span>
          <Input
            id="typed-confirm"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={required}
            className="mt-1"
            autoComplete="off"
          />
        </label>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={dangerous ? "destructive" : "default"}
          disabled={disabled || busy || !satisfied}
          onClick={onConfirm}
        >
          {busy ? statusLabel(status) : confirmLabel}
        </Button>
        <StatusLine status={status} />
      </div>

      {status === "success" && hash && (
        <p className="mt-3 text-sm">
          <span className="font-semibold text-pass">Sent. </span>
          <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="font-mono text-primary underline break-all">
            {hash}
          </a>
        </p>
      )}

      {status === "error" && error && (
        <div className="mt-3 rounded-lg bg-fail/10 px-3 py-2 text-sm" role="alert">
          <p className="font-medium text-[#b42318]">{error.message}</p>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Details</summary>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
              {error.raw}
            </pre>
          </details>
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
      <dt className="font-semibold text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function StatusLine({ status }: { status: AdminActionStatus }) {
  if (status === "idle" || status === "success" || status === "error") return null;
  return <span className="text-sm text-muted-foreground">{statusLabel(status)}</span>;
}

function statusLabel(status: AdminActionStatus): string {
  switch (status) {
    case "simulating":
      return "Simulating…";
    case "signing":
      return "Check your wallet…";
    case "pending":
      return "Waiting for the receipt…";
    default:
      return status;
  }
}
