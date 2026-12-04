// Agent directory: list labels in `agent-directory`, add/remove, save with setAgentDirectory on the company resolver.
// One tx. Validated normalized labels; no duplicates; no unknown trailing comma. Re-reads after the receipt.
"use client";

import { TEXT_KEYS } from "@fleet/sdk";
import { useCallback, useEffect, useState } from "react";
import { zeroAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateAgentDirectory } from "@/lib/admin";
import { publicClient } from "@/lib/chain";
import { company } from "@/lib/company";
import { addLabel, isValidDirectoryLabel, parseDirectory, removeLabel, serializeDirectory } from "@/lib/directory";

export function AgentDirectoryForm({ disabled }: { disabled: boolean }) {
  const [labels, setLabels] = useState<string[]>([]);
  const [saved, setSaved] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const action = useAdminAction();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await publicClient.getEnsText({ name: company.name, key: TEXT_KEYS.DIRECTORY });
      const parsed = parseDirectory(raw);
      setLabels(parsed);
      setSaved(raw ?? "");
      setReadError(null);
    } catch (e) {
      setReadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resolver = company.resolver;
  let serialized = "";
  let serializeError: string | null = null;
  try {
    serialized = serializeDirectory(labels);
  } catch (e) {
    serializeError = e instanceof Error ? e.message : String(e);
  }
  const dirty = serialized !== parseDirectory(saved).join(",") && serialized !== saved;

  function add() {
    try {
      setLabels((l) => addLabel(l, draft));
      setDraft("");
      setFormError(null);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    }
  }

  async function confirm() {
    if (!resolver) return;
    const result = await action.run(
      (clients) => updateAgentDirectory(clients, { resolver, companyName: company.name, labels, registry: company.registry }),
      { action: "update agent-directory", name: company.name },
    );
    if (result) await load();
  }

  return (
    <ConfirmTransaction
      contract={{ name: `${company.name} resolver`, address: resolver ?? zeroAddress }}
      functionName='setText(dnsName, "agent-directory", value)'
      args={[{ name: "agent-directory", value: serialized === "" ? "(empty)" : serialized }]}
      effect={`Replace ${company.name}'s agent-directory with ${labels.length} label${labels.length === 1 ? "" : "s"}: ${serialized || "(empty)"}.`}
      disabled={disabled || !resolver || !!serializeError || loading}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Sign setAgentDirectory"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Agent directory</h3>
        <p className="text-sm text-muted-foreground">
          Labels in <code className="font-mono">agent-directory</code>, relative to {company.name}. Current:{" "}
          <span className="font-mono break-all">{saved || "(empty)"}</span>
        </p>
        {loading && <p className="text-sm text-muted-foreground">Reading agent-directory…</p>}
        {readError && (
          <p className="text-sm font-medium text-destructive" role="alert">
            {readError}
          </p>
        )}
        {labels.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {labels.map((label) => (
              <li key={label} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                <span className="font-mono">{label}</span>
                <button
                  type="button"
                  aria-label={`Remove ${label}`}
                  disabled={disabled}
                  onClick={() => setLabels((l) => removeLabel(l, label))}
                  className="rounded-full px-1 hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="add a label, e.g. agent-c or child.agent-a"
            disabled={disabled}
            className="max-w-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={disabled || !isValidDirectoryLabel(draft.trim())} onClick={add}>
            Add
          </Button>
        </div>
        {formError && (
          <p className="text-sm font-medium text-destructive" role="alert">
            {formError}
          </p>
        )}
        {serializeError && (
          <p className="text-sm font-medium text-destructive" role="alert">
            {serializeError}
          </p>
        )}
        {!dirty && <p className="text-xs text-muted-foreground">No changes.</p>}
      </div>
    </ConfirmTransaction>
  );
}
