import { describe, expect, it } from "vitest";
import {
  addLabel,
  hasTrailingComma,
  isValidDirectoryLabel,
  parseDirectory,
  removeLabel,
  serializeDirectory,
  validateDirectoryRaw,
} from "@/lib/directory";

describe("parseDirectory", () => {
  it("splits, trims, drops empties", () => {
    expect(parseDirectory("agent-a, agent-b ,child.agent-a")).toEqual(["agent-a", "agent-b", "child.agent-a"]);
    expect(parseDirectory("")).toEqual([]);
    expect(parseDirectory(null)).toEqual([]);
    expect(parseDirectory(undefined)).toEqual([]);
    expect(parseDirectory("agent-a,")).toEqual(["agent-a"]); // lenient read
  });
});

describe("serializeDirectory", () => {
  it("validates normalized labels, no dups, no trailing comma", () => {
    expect(serializeDirectory(["agent-a", "child.agent-a"])).toBe("agent-a,child.agent-a");
    expect(serializeDirectory([])).toBe("");
    expect(() => serializeDirectory(["agent-a", "agent-a"])).toThrow(/duplicate/);
    expect(() => serializeDirectory(["Agent-A"])).toThrow();
    expect(() => serializeDirectory(["agent a"])).toThrow();
    expect(() => serializeDirectory([""])).toThrow();
    expect(() => serializeDirectory(["agent-a,"])).toThrow();
  });
});

describe("addLabel / removeLabel", () => {
  it("adds validated, rejects dup; removes", () => {
    expect(addLabel(["agent-a"], "agent-b")).toEqual(["agent-a", "agent-b"]);
    expect(() => addLabel(["agent-a"], "agent-a")).toThrow(/already/);
    expect(() => addLabel(["agent-a"], "Agent-A")).toThrow();
    expect(() => addLabel(["agent-a"], "a b")).toThrow();
    expect(removeLabel(["agent-a", "agent-b"], "agent-a")).toEqual(["agent-b"]);
  });
});

describe("isValidDirectoryLabel", () => {
  it("normalized labels, incl. nested; rejects comma/empty/unnormalized", () => {
    expect(isValidDirectoryLabel("agent-a")).toBe(true);
    expect(isValidDirectoryLabel("child.agent-a")).toBe(true);
    expect(isValidDirectoryLabel("agent-a,")).toBe(false);
    expect(isValidDirectoryLabel("")).toBe(false);
    expect(isValidDirectoryLabel("Agent-A")).toBe(false);
  });
});

describe("hasTrailingComma + validateDirectoryRaw", () => {
  it("rejects unknown trailing comma", () => {
    expect(hasTrailingComma("agent-a,")).toBe(true);
    expect(hasTrailingComma("agent-a, ")).toBe(true);
    expect(hasTrailingComma("agent-a")).toBe(false);
    expect(() => validateDirectoryRaw("agent-a,")).toThrow(/trailing comma/);
    expect(validateDirectoryRaw("agent-a, agent-b")).toEqual(["agent-a", "agent-b"]);
    expect(validateDirectoryRaw("")).toEqual([]);
    expect(() => validateDirectoryRaw("agent-a,agent-a")).toThrow(/duplicate/);
  });
});
