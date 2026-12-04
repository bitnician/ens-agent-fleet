// Retire an agent: @fleet/sdk/admin retireAgent — resolver multicall revoke endpoint SET_TEXT + clear
// agent-endpoint[mcp] + agent-signer, verify roles-are-zero, then unregister the name. Typed confirmation.
// Re-checks owner on the registry holding the name; re-reads afterward. NOTE: this UNREGISTERS the name.
"use client";

import { permissionedResolverAbi, TEXT_KEYS, textKeyResource } from "@fleet/sdk";
import { retireAgent } from "@fleet/sdk/admin";
import { useState } from "react";
import { type Address, getAddress, isAddress, type PublicClient, zeroAddress } from "viem";
import { ConfirmTransaction } from "@/components/manage/confirm-transaction";
import { useAdminAction } from "@/components/manage/use-admin-action";
import { Input } from "@/components/ui/input";
import { assertAdminAuthority } from "@/lib/admin";
import { deploymentAgents } from "@/lib/company";
import { readTarget, toTarget } from "@/lib/namespace";

export function RetireAgentForm({ disabled, defaultName }: { disabled: boolean; defaultName?: string }) {
  const [name, setName] = useState(defaultName ?? "");
  const [endpointKey, setEndpointKey] = useState("");
  const [result, setResult] = useState<{ rolesZero: boolean; unregistered: boolean } | null>(null);
  const action = useAdminAction();

  const nameTrimmed = name.trim();
  const validName = (() => {
    try {
      return nameTrimmed.length > 0 && toTarget(nameTrimmed).kind === "agent";
    } catch {
      return false;
    }
  })();
  const endpointOk = isAddress(endpointKey.trim(), { strict: false });

  // suggest the agent's known endpoint key from the deployments file
  const known = validName ? deploymentAgents[toTarget(nameTrimmed).label]?.endpointKey : undefined;

  async function confirm() {
    if (!validName || !endpointOk) return;
    const target = toTarget(nameTrimmed);
    await action.run(
      async (clients) => {
        const entry = await readTarget(clients.publicClient, target);
        if (entry.resolver === zeroAddress) throw new Error(`${target.name} has no resolver`);
        // re-check authority on the registry holding the name, immediately before sending
        await assertAdminAuthority(clients, { registry: entry.registry });
        const out = await retireAgent(clients, {
          name: target.name,
          registry: entry.registry,
          resolver: entry.resolver,
          endpointKey: getAddress(endpointKey.trim()) as Address,
        });
        // re-read after the receipt: roles-are-zero checks + name no longer resolves
        const key = endpointKey.trim() as Address;
        const rolesLeft = await readRolesLeft(clients.publicClient, entry.resolver, key);
        const after = await readTarget(clients.publicClient, target).catch(() => null);
        const unregistered = !after || after.resolver === zeroAddress;
        setResult({ rolesZero: rolesLeft === 0n, unregistered });
        return out;
      },
      { action: "retire agent", name: target.name },
    );
  }

  return (
    <ConfirmTransaction
      contract={{ name: "PermissionedResolver + registry", address: "0x0000000000000000000000000000000000000000" }}
      functionName="multicall(revokeRoles + setText clears) + unregister"
      args={[
        { name: "name", value: nameTrimmed || "—" },
        { name: "endpointKey", value: endpointKey.trim() || "—" },
        { name: "clears", value: "agent-endpoint[mcp], agent-signer" },
        { name: "endpoint SET_TEXT", value: "revoked" },
      ]}
      effect={`Retire ${nameTrimmed || "…"}: revoke endpoint key's SET_TEXT on agent-endpoint[mcp], clear agent-endpoint[mcp] + agent-signer (agent-context kept), verify roles are zero, then UNREGISTER the name. The name stops resolving and its label can be reused. Irreversible.`}
      dangerous
      typedConfirmation={nameTrimmed || undefined}
      typedConfirmationHint={`Type ${nameTrimmed || "the full name"} to confirm retirement`}
      disabled={disabled || !validName || !endpointOk}
      status={action.status}
      hash={action.hash}
      error={action.error}
      onConfirm={() => void confirm()}
      confirmLabel="Retire agent"
    >
      <div className="space-y-3">
        <h3 className="text-base font-extrabold tracking-tight">Retire an agent</h3>
        <p className="text-sm text-muted-foreground">This unregisters the name and revokes/clears records. It is not reversible by this console.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Agent name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="agent-c" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">Endpoint key to revoke</span>
            <Input value={endpointKey} onChange={(e) => setEndpointKey(e.target.value)} placeholder={known ?? "0x…"} className="mt-1" />
            {known && endpointKey.trim() === "" && (
              <button type="button" className="mt-1 text-xs text-primary underline" onClick={() => setEndpointKey(known)}>
                use known endpoint key {known}
              </button>
            )}
          </label>
        </div>
        {action.status === "success" && result && (
          <ul className="space-y-1 text-sm">
            <li className={result.rolesZero ? "text-pass" : "text-destructive"}>
              {result.rolesZero ? "✓" : "✗"} endpoint key roles are zero (endpoint resource + root)
            </li>
            <li className={result.unregistered ? "text-pass" : "text-destructive"}>
              {result.unregistered ? "✓" : "✗"} name is unregistered (no resolver)
            </li>
          </ul>
        )}
      </div>
    </ConfirmTransaction>
  );
}

async function readRolesLeft(clientPub: PublicClient, resolver: Address, key: Address): Promise<bigint> {
  const resource = textKeyResource(TEXT_KEYS.ENDPOINT_MCP);
  const [onKey, atRoot] = await Promise.all([
    clientPub.readContract({ address: resolver, abi: permissionedResolverAbi, functionName: "roles", args: [resource, key] }),
    clientPub.readContract({ address: resolver, abi: permissionedResolverAbi, functionName: "roles", args: [0n, key] }),
  ]);
  return onKey + atRoot;
}
