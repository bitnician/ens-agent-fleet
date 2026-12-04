// Create an agent: label, context, identity address, endpoint key address. createAgent on the company registry
// deploys a FRESH PermissionedResolver (never reuse), reserves the entry, grants endpoint-key SET_TEXT on
// agent-endpoint[mcp]. Pre-checks label availability; re-runs assertDistinctResolvers after. Optionally generates
// a browser-only throwaway keypair, shown once + downloadable, never stored.
"use client";

import { createAgent } from "@fleet/sdk/admin";
import { useState } from "react";
import { type Address, isAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { assertAdminAuthority, checkLabelAvailable, isSingleNormalizedLabel, recheckDistinctResolvers } from "@/lib/admin";
import { publicClient, deployments } from "@/lib/chain";
import { company } from "@/lib/company";
import { updateAgentDirectory } from "@/lib/admin";
import { parseDirectory } from "@/lib/directory";
import { generateThrowawayKey, downloadText, throwawayKeyJson, type ThrowawayKey } from "@/lib/throwaway-key";
import { TEXT_KEYS } from "@fleet/sdk";

export function CreateAgentForm({ disabled }: { disabled: boolean }) {
  const [label, setLabel] = useState("");
  const [context, setContext] = useState("");
  const [identity, setIdentity] = useState("");
  const [endpointKey, setEndpointKey] = useState("");
  const [availability, setAvailability] = useState<{ available: boolean; reason?: string } | null>(null);
  const [throwaway, setThrowaway] = useState<ThrowawayKey | null>(null);
  const [created, setCreated] = useState<{ name: string; resolver: string } | null>(null);
  const action = useAdminAction();
  const directoryAction = useAdminAction();

  const labelTrimmed = label.trim();
  const validLabel = isSingleNormalizedLabel(labelTrimmed);
  const identityOk = isAddress(identity.trim(), { strict: false });
  const endpointOk = isAddress(endpointKey.trim(), { strict: false });

  async function checkAvailable() {
    const result = await checkLabelAvailable(publicClient, company.registry, labelTrimmed);
    setAvailability(result);
  }

  async function confirm() {
    await action.run(
      async (clients) => {
        // re-check label availability + authority immediately before sending
        const available = await checkLabelAvailable(clients.publicClient, company.registry, labelTrimmed);
        if (!available.available) throw new Error(available.reason ?? "label not available");
        await assertAdminAuthority(clients, { registry: company.registry });
        const result = await createAgent(clients, {
          deployments,
          registry: company.registry,
          companyName: company.name,
          label: labelTrimmed,
          context: context.trim(),
          identity: identity.trim() as Address,
          endpointKey: endpointKey.trim() as Address,
        });
        // Never reuse a resolver: re-run the one-resolver-per-name invariant after creating.
        await recheckDistinctResolvers(clients, [result.name]);
        setCreated({ name: result.name, resolver: result.resolver });
        return result;
      },
      { action: "create agent", name: `${labelTrimmed}.${company.name}` },
    );
  }

  async function addToDirectory() {
    const resolver = company.resolver;
    if (!resolver || !created) return;
    const raw = await publicClient.getEnsText({ name: company.name, key: TEXT_KEYS.DIRECTORY });
    const labels = parseDirectory(raw);
    const next = labels.includes(labelTrimmed) ? labels : [...labels, labelTrimmed];
    await directoryAction.run(
      (clients) => updateAgentDirectory(clients, { resolver, companyName: company.name, labels: next, registry: company.registry }),
      { action: "add to agent-directory", name: created.name },
    );
  }

  function generateThrowaway() {
    const key = generateThrowawayKey();
    setThrowaway(key); // shown once; never persisted
    setIdentity(key.address);
    setEndpointKey(key.address);
  }

  return (
    <ConfirmTransaction
      contract={{ name: `${company.name} registry`, address: company.registry }}
      functionName="register + deployProxy + grantSetterRoles"
      args={[
        { name: "label", value: labelTrimmed || "—" },
        { name: "name", value: labelTrimmed ? `${labelTrimmed}.${company.name}` : "—" },
        { name: "context", value: context.trim() || "(empty)" },
        { name: "agent-signer (identity)", value: identity.trim() || "—" },
        { name: "endpointKey", value: endpointKey.trim() || "—" },
      ]}
      effect={`Deploy a FRESH PermissionedResolver for ${labelTrimmed || "…"}.${company.name}, reserve the name (no owner token, never expires), seed agent-context + agent-signer, and grant endpointKey SET_TEXT on ${TEXT_KEYS.ENDPOINT_MCP} only. Nothing else is granted.`}
      dangerous
      typedConfirmation={labelTrimmed || undefined}
      typedConfirmationHint={`Type ${labelTrimmed || "the label"} to confirm`}
      disabled={disabled || !validLabel || !identityOk || !endpointOk || (availability ? !availability.available : false)}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Create agent"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Create an agent</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Label</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="agent-c" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Context (agent-context)</span>
            <Input value={context} onChange={(e) => setContext(e.target.value)} placeholder="what this agent does" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Identity address (agent-signer)</span>
            <Input value={identity} onChange={(e) => setIdentity(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Endpoint key address</span>
            <Input value={endpointKey} onChange={(e) => setEndpointKey(e.target.value)} placeholder="0x…" className="mt-1" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!validLabel || disabled} onClick={() => void checkAvailable()}>
            Check label availability
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={generateThrowaway}>
            Generate throwaway key
          </Button>
        </div>
        {!validLabel && labelTrimmed.length > 0 && (
          <p className="text-sm text-muted-foreground">Label must be a single normalized segment (no dot, lowercase).</p>
        )}
        {availability && (
          <p className={`text-sm ${availability.available ? "text-pass" : "text-destructive"}`}>
            {availability.available ? "Label is available." : availability.reason}
          </p>
        )}
        {throwaway && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm" role="note">
            <p className="font-semibold text-destructive">Throwaway test key — shown once, never reuse, never fund on mainnet.</p>
            <p className="mt-1 break-all font-mono text-xs">address: {throwaway.address}</p>
            <p className="mt-1 break-all font-mono text-xs">privateKey: {throwaway.privateKey}</p>
            <p className="mt-2 text-xs text-muted-foreground">Filled identity + endpoint key. Not stored anywhere. Copy/download it now or it is lost.</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => downloadText(`throwaway-${throwaway.address}.json`, throwawayKeyJson(throwaway))}>
              Download key
            </Button>
          </div>
        )}
        {created && (
          <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="font-semibold">Created {created.name}</p>
            <p className="break-all font-mono text-xs">resolver: {created.resolver}</p>
            <p className="mt-2 text-xs text-muted-foreground">One-resolver-per-name invariant re-checked. Adding the label to agent-directory is a separate transaction.</p>
            <Button type="button" size="sm" className="mt-2" disabled={disabled} onClick={() => void addToDirectory()}>
              {directoryAction.status === "success" ? "Added to directory" : "Add to agent-directory"}
            </Button>
          </div>
        )}
      </div>
    </ConfirmTransaction>
  );
}
