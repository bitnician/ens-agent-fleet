// Optional browser-only throwaway keypair for a new agent. Generated in-memory, shown once, offered for download,
// NEVER stored (no localStorage, no network, no logging). It is a test key on a test network; never reuse it.
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

export type ThrowawayKey = { address: Address; privateKey: Hex };

/** A fresh random keypair. The private key is returned once; the caller must not persist it. */
export function generateThrowawayKey(): ThrowawayKey {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  return { address: account.address, privateKey };
}

/** A downloadable JSON payload for a throwaway key (never auto-saved). */
export function throwawayKeyJson(key: ThrowawayKey): string {
  return JSON.stringify(
    { address: key.address, privateKey: key.privateKey, warning: "throwaway test key; never reuse; never fund on mainnet" },
    null,
    2,
  );
}

/** Trigger a browser download of `content` as `filename`. No server. */
export function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
