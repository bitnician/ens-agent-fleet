import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { assertGitIgnored } from "../lib/keys.js";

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
