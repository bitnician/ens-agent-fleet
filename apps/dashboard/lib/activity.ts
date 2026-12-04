// Session activity log: transactions sent in this browser, in localStorage. No backend. Never throws.
export type ActivityEntry = {
  /** Transaction hash. */
  hash: string;
  /** Short action label, e.g. "set agent-endpoint[mcp]". */
  action: string;
  /** Name the action targeted, e.g. "agent-a.agentfleet.eth". */
  name?: string;
  /** ISO-8601 timestamp. */
  at: string;
};

const STORAGE_KEY = "ens-agent-fleet.manage.activity.v1";
/** Dispatched on window when the log changes, so panels can refresh. */
export const ACTIVITY_EVENT = "ens-agent-fleet:activity";

/** Read the log, newest first. Corrupt or unavailable storage reads as empty. */
export function readActivity(): ActivityEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isActivityEntry);
  } catch {
    return [];
  }
}

/** Append an entry (newest first), persist, notify listeners. */
export function addActivity(entry: ActivityEntry): void {
  if (typeof window === "undefined") return;
  const next = [entry, ...readActivity()].slice(0, 200);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage full / disabled: the chain is the source of truth; ignore */
  }
  window.dispatchEvent(new Event(ACTIVITY_EVENT));
}

/** Clear the session log. */
export function clearActivity(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(ACTIVITY_EVENT));
}

function isActivityEntry(value: unknown): value is ActivityEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.hash === "string" && typeof v.action === "string" && typeof v.at === "string";
}
