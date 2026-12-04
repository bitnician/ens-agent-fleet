// `agent-directory` on the company resolver: comma-separated agent labels relative to the company name.
// Reuse @fleet/sdk/admin `encodeDirectory` for final validation; these helpers parse/validate the UI list.
import { encodeDirectory } from "@fleet/sdk/admin";
import { splitLabel } from "@/lib/namespace";

/** Parse a raw `agent-directory` value into trimmed labels. Lenient for display; empty segments dropped. */
export function parseDirectory(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

/** True if a raw value ends with a comma (unknown trailing comma) — rejected on save. */
export function hasTrailingComma(raw: string): boolean {
  return /,\s*$/.test(raw);
}

/** A label is one or more normalized dot-separated segments; not empty; no comma. */
export function isValidDirectoryLabel(label: string): boolean {
  try {
    splitLabel(label);
    return label.length > 0;
  } catch {
    return false;
  }
}

/**
 * Validate + serialize a directory list: every label normalized (no unknown trailing comma possible), no duplicates.
 * Delegates to `encodeDirectory`. Returns the comma-separated value to store.
 */
export function serializeDirectory(labels: readonly string[]): string {
  return encodeDirectory(labels.map((l) => l.trim()).filter((l) => l.length > 0));
}

/** Add `label` if absent (validated), returning a new list. */
export function addLabel(labels: readonly string[], label: string): string[] {
  const trimmed = label.trim();
  if (!isValidDirectoryLabel(trimmed)) throw new Error(`"${label}" is not a normalized label`);
  if (labels.includes(trimmed)) throw new Error(`"${trimmed}" is already in the directory`);
  return [...labels, trimmed];
}

/** Remove `label`, returning a new list. */
export function removeLabel(labels: readonly string[], label: string): string[] {
  return labels.filter((l) => l !== label);
}

/** Validate a raw comma-separated string as a directory value (no trailing comma, no dups, normalized). */
export function validateDirectoryRaw(raw: string): string[] {
  if (hasTrailingComma(raw)) throw new Error("no unknown trailing comma");
  const labels = raw === "" ? [] : raw.split(",").map((s) => s.trim());
  return labels.length === 0 ? [] : serializeDirectory(labels).split(",");
}
