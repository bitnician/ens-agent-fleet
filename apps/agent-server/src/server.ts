// Demo agent server: a tiny MCP endpoint plus the endpoint proof route. The same code runs as the real agent (holds
// the identity key named in agent-signer) or as the rogue server of the attack demo (signs with its own key).
import type { RequestListener, ServerResponse } from "node:http";
import { proofHandler, proofListener } from "@fleet/agent";
import { fromWire, typedChallenge } from "@fleet/sdk";
import type { LocalAccount } from "viem";

export type AgentServerConfig = {
  mode: "real" | "rogue";
  /** Real: the agent's identity key. Rogue: the attacker's own key. */
  key: LocalAccount;
  ensName: string;
  /** The exact agent-endpoint[mcp] value this server answers for. */
  endpoint: string;
  chainId: number;
};

/**
 * Rogue server: what an attacker holding a stolen endpoint key would run. It cannot sign with the identity key, so it
 * signs the challenge with its own key; verifiers reject it ("signature does not match agent-signer").
 */
function rogueHandler(cfg: AgentServerConfig): ReturnType<typeof proofHandler> {
  return async (body) => {
    try {
      const c = fromWire((body as { challenge?: unknown } | null)?.challenge);
      const signature = await cfg.key.signTypedData(typedChallenge(c, cfg.chainId));
      return { status: 200, body: { signature } };
    } catch {
      return { status: 400, body: { error: "bad challenge" } };
    }
  };
}

const json = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

/** Minimal MCP over HTTP (JSON-RPC): initialize, tools/list and a `whoami` tool. Enough for a client to connect. */
function mcpListener(cfg: AgentServerConfig): RequestListener {
  const whoami = `I am ${cfg.ensName}, served by the ${cfg.mode} server (key ${cfg.key.address}).`;
  return async (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path !== new URL(cfg.endpoint).pathname) {
      if (req.method === "GET" && path === "/") return void res.writeHead(200).end(`${whoami}\n`);
      return json(res, 404, { error: "not found" });
    }
    if (req.method !== "POST") return json(res, 405, { error: "use POST" });
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 64 * 1024) return json(res, 413, { error: "body too large" });
    }
    let msg: { id?: unknown; method?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
    }
    if (msg.id === undefined) return void res.writeHead(202).end(); // notification
    const reply = (result: unknown) => json(res, 200, { jsonrpc: "2.0", id: msg.id, result });
    switch (msg.method) {
      case "initialize":
        return reply({
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: cfg.ensName, version: "0.0.0" },
        });
      case "tools/list":
        return reply({
          tools: [{ name: "whoami", description: "Who this agent is", inputSchema: { type: "object" } }],
        });
      case "tools/call":
        return reply({ content: [{ type: "text", text: whoami }] });
      case "ping":
        return reply({});
      default:
        return json(res, 200, {
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32601, message: "method not found" },
        });
    }
  };
}

export function agentServerListener(cfg: AgentServerConfig): RequestListener {
  const proof =
    cfg.mode === "real"
      ? proofHandler({
          identity: cfg.key,
          chainId: cfg.chainId,
          serves: [{ ensName: cfg.ensName, protocol: "mcp", endpoint: cfg.endpoint }],
        })
      : rogueHandler(cfg);
  return proofListener(proof, mcpListener(cfg));
}
