// Agent keys live in .env only (written by gen-agent-keys). Values are never printed.
import type { Hex } from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";

/** `.env` variable names for an agent's keys, e.g. AGENT_A_IDENTITY_KEY for agent-a. */
export const agentKeyVars = (label: string) => {
  const base = label.toUpperCase().replace(/[^A-Z0-9]/g, "_");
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
