// node:http glue for the proof route. Add it to an MCP server, or serve it on its own with createServer(proofListener()).
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { PROOF_PATH } from "@fleet/sdk";
import type { proofHandler } from "./proof.js";

const MAX_BODY = 16 * 1024;
/** Browsers (the dashboard's Verify page) call the proof route cross-origin. Nothing secret is returned. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "600",
};

const send = (res: ServerResponse, status: number, body?: unknown) => {
  res.writeHead(status, { ...CORS, ...(body === undefined ? {} : { "content-type": "application/json" }) });
  res.end(body === undefined ? undefined : JSON.stringify(body));
};

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) return undefined;
  }
  return raw;
}

/**
 * Serves `POST /.well-known/ens-agent-proof` with `handler`. Other requests go to `next`, or get a 404.
 */
export function proofListener(handler: ReturnType<typeof proofHandler>, next?: RequestListener): RequestListener {
  return async (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path !== PROOF_PATH) {
      if (next) return next(req, res);
      return send(res, 404, { error: "not found" });
    }
    if (req.method === "OPTIONS") return send(res, 204);
    if (req.method !== "POST") return send(res, 405, { error: "use POST" });
    const raw = await readBody(req);
    if (raw === undefined) return send(res, 413, { error: "body too large" });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: "body is not JSON" });
    }
    const out = await handler(body);
    send(res, out.status, out.body);
  };
}
