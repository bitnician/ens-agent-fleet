// Entry point. Env: AGENT_MODE (real | rogue), AGENT_NAME, AGENT_ENDPOINT (the exact agent-endpoint[mcp] URL),
// AGENT_KEY (real: the identity key; rogue: optional, a fresh key per start if unset), PORT (default 8080).
import { createServer } from "node:http";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { agentServerListener } from "./server.js";

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const mode = env("AGENT_MODE");
if (mode !== "real" && mode !== "rogue") throw new Error("AGENT_MODE must be real or rogue");
const rawKey = process.env.AGENT_KEY ?? (mode === "rogue" ? generatePrivateKey() : undefined);
if (!rawKey || !/^0x[0-9a-fA-F]{64}$/.test(rawKey)) throw new Error("AGENT_KEY is missing or malformed (not shown)");
const key = privateKeyToAccount(rawKey as Hex);
const endpoint = env("AGENT_ENDPOINT");
if (new URL(endpoint).protocol !== "https:")
  console.warn("warning: AGENT_ENDPOINT is not https; verifiers will refuse it");

const cfg = { mode, key, ensName: env("AGENT_NAME"), endpoint, chainId: sepolia.id } as const;
const port = Number(process.env.PORT ?? 8080);
createServer(agentServerListener(cfg)).listen(port, "0.0.0.0", () => {
  console.log(`${mode} agent server for ${cfg.ensName} (${endpoint}), key ${key.address}, port ${port}`);
});
