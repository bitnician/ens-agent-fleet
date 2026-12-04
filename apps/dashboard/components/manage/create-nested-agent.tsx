// Create a nested agent: attachSubregistry(...) then createAgent with registry = child registry, companyName =
// parent name, label. Then add `child.<parent>` to agent-directory (separate step). Re-checks authority on both
// the parent registry and the fresh child registry, re-runs assertDistinctResolvers, fresh resolver always.
"use client";

import { TEXT_KEYS } from "@fleet/sdk";
import { useState } from "react";
import { type Address, isAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createNestedAgent, isSingleNormalizedLabel, updateAgentDirectory } from "@/lib/admin";
import { publicClient } from "@/lib/chain";
import { company } from "@/lib/company";
import { parseDirectory } from "@/lib/directory";

export function CreateNestedAgent({ disabled }: { disabled: boolean }) {
  const [parentName, setParentName] = useState("");
  const [label, setLabel] = useState("child");
  const [context, setContext] = useState("");
  const [identity, setIdentity] = useState("");
  const [endpointKey, setEndpointKey] = useState("");
  const [created, setCreated] = useState<{ name: string; childRegistry: string; directoryLabel: string } | null>(null);
  const action = useAdminAction();
  const directoryAction = useAdminAction();

  const parentTrimmed = parentName.trim();
  const labelTrimmed = label.trim();
  const validParent = (() => {
    try {
      return parentTrimmed.length > 0 && !parentTrimmed.startsWith(".");
    } catch {
      return false;
    }
  })();
  const validLabel = isSingleNormalizedLabel(labelTrimmed);
  const identityOk = isAddress(identity.trim(), { strict: false });
  const endpointOk = isAddress(endpointKey.trim(), { strict: false });
  const fullName = parentTrimmed ? `${labelTrimmed}.${parentTrimmed}` : "—";

  async function confirm() {
    await action.run(
      async (clients) => {
        const result = await createNestedAgent(clients, {
          parentName: parentTrimmed,
          label: labelTrimmed,
          context: context.trim(),
          identity: identity.trim() as Address,
          endpointKey: endpointKey.trim() as Address,
        });
        setCreated({ name: result.name, childRegistry: result.childRegistry, directoryLabel: result.directoryLabel });
        return result;
      },
      { action: "create nested agent", name: fullName },
    );
  }

  async function addToDirectory() {
    const resolver = company.resolver;
    if (!resolver || !created) return;
    const raw = await publicClient.getEnsText({ name: company.name, key: TEXT_KEYS.DIRECTORY });
    const labels = parseDirectory(raw);
    const next = labels.includes(created.directoryLabel) ? labels : [...labels, created.directoryLabel];
    await directoryAction.run(
      (clients) => updateAgentDirectory(clients, { resolver, companyName: company.name, labels: next, registry: company.registry }),
      { action: "add to agent-directory", name: created.name },
    );
  }

  return (
    <ConfirmTransaction
      contract={{ name: `${parentTrimmed || "…"} registry`, address: company.registry }}
      functionName="attachSubregistry + createAgent"
      args={[
        { name: "parent", value: parentTrimmed || "—" },
        { name: "nested label", value: labelTrimmed || "—" },
        { name: "name", value: fullName },
        { name: "context", value: context.trim() || "(empty)" },
        { name: "agent-signer", value: identity.trim() || "—" },
        { name: "endpointKey", value: endpointKey.trim() || "—" },
      ]}
      effect={`Deploy a child registry under ${parentTrimmed || "…"}, then create ${fullName} in it with a FRESH resolver, reserving it and granting endpointKey SET_TEXT on ${TEXT_KEYS.ENDPOINT_MCP} only. Add "${labelTrimmed || "child"}.${parentTrimmed}" to agent-directory separately.`}
      dangerous
      typedConfirmation={labelTrimmed || undefined}
      typedConfirmationHint={`Type ${labelTrimmed || "the nested label"} to confirm`}
      disabled={disabled || !validParent || !validLabel || !identityOk || !endpointOk}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Create nested agent"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Create a nested agent</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Parent agent</span>
            <Input value={parentName} onChange={(e) => setParentName(e.target.value)} placeholder="agent-a" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Nested label</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="child" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Context</span>
            <Input value={context} onChange={(e) => setContext(e.target.value)} className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Identity address</span>
            <Input value={identity} onChange={(e) => setIdentity(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Endpoint key address</span>
            <Input value={endpointKey} onChange={(e) => setEndpointKey(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
        </div>
        {created && (
          <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="font-semibold">Created {created.name}</p>
            <p className="break-all font-mono text-xs">child registry: {created.childRegistry}</p>
            <p className="mt-1 text-xs text-muted-foreground">Invariant re-checked. Add <span className="font-mono">{created.directoryLabel}</span> to agent-directory (separate tx):</p>
            <Button type="button" size="sm" className="mt-2" disabled={disabled} onClick={() => void addToDirectory()}>
              {directoryAction.status === "success" ? "Added to directory" : `Add ${created.directoryLabel} to directory`}
            </Button>
          </div>
        )}
      </div>
    </ConfirmTransaction>
  );
}
