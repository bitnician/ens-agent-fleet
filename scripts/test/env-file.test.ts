import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { appendSecrets, assertGitIgnored } from "../lib/keys.js";

let repo: string;
beforeAll(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "fleet-env-")));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  writeFileSync(join(repo, ".gitignore"), ".env\n");
});

describe("assertGitIgnored", () => {
  it("accepts a git-ignored env file, existing or not", () => {
    expect(() => assertGitIgnored(join(repo, ".env"))).not.toThrow();
  });

  it("refuses a path git would track", () => {
    expect(() => assertGitIgnored(join(repo, "keys.txt"))).toThrow(/not git-ignored/);
  });

  it("accepts a path outside any git repository", () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "fleet-nogit-")));
    expect(() => assertGitIgnored(join(outside, ".env"))).not.toThrow();
  });
});

describe("appendSecrets", () => {
  it("appends and leaves the file readable by its owner only, even if it existed with wider permissions", () => {
    const path = join(repo, ".env");
    writeFileSync(path, "A=1", { mode: 0o644 });
    appendSecrets(path, "B=2\n");
    expect(readFileSync(path, "utf8")).toBe("A=1\nB=2\n");
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });
});
