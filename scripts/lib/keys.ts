// Agent keys live in .env only (written by gen-agent-keys). Values are never printed.
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Hex } from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";

/**
 * `.env` variable names for an agent's keys: AGENT_A_IDENTITY_KEY for agent-a, CHILD__AGENT_A_IDENTITY_KEY for the
 * nested child.agent-a (a dot becomes `__`, so it cannot collide with child-agent-a). gen-agent-keys still refuses
 * names that already exist, which covers the rare remaining look-alikes (labels with `--`).
 */
export const agentKeyVars = (label: string) => {
  const base = label
    .toUpperCase()
    .split(".")
    .map((part) => part.replace(/[^A-Z0-9]/g, "_"))
    .join("__");
  return { identity: `${base}_IDENTITY_KEY`, endpoint: `${base}_ENDPOINT_KEY` };
};

/** The agent's account for `kind`, from process.env (load .env with --env-file). */
export function agentAccount(label: string, kind: "identity" | "endpoint"): PrivateKeyAccount {
  const name = agentKeyVars(label)[kind];
  const key = process.env[name];
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error(`${name} is missing or malformed in .env (value not shown)`);
  return privateKeyToAccount(key as Hex);
}

/**
 * Throws unless git ignores `path` (a file meant to hold private keys). A path outside any git repository is accepted:
 * there is nothing it could be committed to.
 */
export function assertGitIgnored(path: string): void {
  const { status } = spawnSync("git", ["check-ignore", "-q", path], { cwd: dirname(path), stdio: "ignore" });
  if (status === 0 || status === 128) return; // ignored, or not in a repository
  throw new Error(`${path} is not git-ignored: refusing to write private keys there`);
}

/** Appends `lines` to an env file on a new line, then sets it to 0600 (appendFileSync's mode only applies on create). */
export function appendSecrets(path: string, lines: string): void {
  const existing = existsSync(path) ? readFileSync(path, "utf8") : "";
  const prefix = existing === "" || existing.endsWith("\n") ? "" : "\n";
  appendFileSync(path, `${prefix}${lines}`, { mode: 0o600 });
  chmodSync(path, 0o600);
}
