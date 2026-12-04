import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addActivity, clearActivity, readActivity, type ActivityEntry } from "@/lib/activity";

const STORAGE_KEY = "ens-agent-fleet.manage.activity.v1";

function makeWindow() {
  const store = new Map<string, string>();
  return {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    dispatchEvent: () => true,
  };
}

const entry = (over: Partial<ActivityEntry> = {}): ActivityEntry => ({
  hash: `0x${"a".repeat(64)}`,
  action: "set agent-endpoint[mcp]",
  name: "agent-a.agentfleet.eth",
  at: "2026-12-05T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  (globalThis as { window?: unknown }).window = makeWindow();
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("activity log", () => {
  it("empty when no window / no data / corrupt", () => {
    delete (globalThis as { window?: unknown }).window;
    expect(readActivity()).toEqual([]);
    (globalThis as { window?: unknown }).window = makeWindow();
    expect(readActivity()).toEqual([]);
    const w = (globalThis as { window: { localStorage: { setItem(k: string, v: string): void } } }).window;
    w.localStorage.setItem(STORAGE_KEY, "{not json");
    expect(readActivity()).toEqual([]);
  });

  it("add reads back newest-first; clear empties", () => {
    addActivity(entry({ action: "first" }));
    addActivity(entry({ action: "second", hash: `0x${"b".repeat(64)}` }));
    const list = readActivity();
    expect(list.map((e) => e.action)).toEqual(["second", "first"]);
    expect(list[0]?.hash).toBe(`0x${"b".repeat(64)}`);
    clearActivity();
    expect(readActivity()).toEqual([]);
  });

  it("preserves {hash, action, name, at}; name optional", () => {
    addActivity(entry());
    const got = readActivity()[0];
    expect(got).toMatchObject({ hash: `0x${"a".repeat(64)}`, action: "set agent-endpoint[mcp]", name: "agent-a.agentfleet.eth", at: "2026-12-05T00:00:00.000Z" });
    addActivity({ hash: `0x${"c".repeat(64)}`, action: "x", at: "t" });
    expect(readActivity()[0]?.name).toBeUndefined();
  });
});
