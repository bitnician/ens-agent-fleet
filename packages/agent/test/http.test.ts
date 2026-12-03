import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { PROOF_PATH } from "@fleet/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { proofListener } from "../src/http.js";

let server: Server;
let origin: string;
const seen: unknown[] = [];

beforeAll(async () => {
  const handler = async (body: unknown) => {
    seen.push(body);
    return { status: 200 as const, body: { signature: "0xabcd" as const } };
  };
  server = createServer(proofListener(handler, (_, res) => res.writeHead(200).end("mcp")));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());

const post = (body: string, path = PROOF_PATH) => fetch(`${origin}${path}`, { method: "POST", body });

describe("proofListener", () => {
  it("passes the parsed JSON body to the handler and returns its answer with CORS headers", async () => {
    const res = await post(JSON.stringify({ challenge: { a: 1 } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({ signature: "0xabcd" });
    expect(seen.at(-1)).toEqual({ challenge: { a: 1 } });
  });

  it("answers a CORS preflight", async () => {
    const res = await fetch(`${origin}${PROOF_PATH}`, { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("refuses GET, bad JSON and bodies over 16 KiB", async () => {
    expect((await fetch(`${origin}${PROOF_PATH}`)).status).toBe(405);
    expect((await post("{not json")).status).toBe(400);
    expect((await post(JSON.stringify({ pad: "x".repeat(17 * 1024) }))).status).toBe(413);
  });

  it("hands other paths to the next listener", async () => {
    const res = await post("{}", "/mcp");
    expect(await res.text()).toBe("mcp");
  });
});
