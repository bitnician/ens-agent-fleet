import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// pnpm installs one viem per peer set (typescript, zod). If the dashboard and @fleet/sdk ever resolve different
// copies, the bundle ships viem twice and errors thrown by one copy fail instanceof checks in the other.
const viemFrom = (pkgJson: string) => realpathSync(createRequire(pkgJson).resolve("viem"));

it("resolves the same viem instance as @fleet/sdk", () => {
  const dashboard = viemFrom(fileURLToPath(new URL("../package.json", import.meta.url)));
  const sdk = viemFrom(fileURLToPath(new URL("../../../packages/sdk/package.json", import.meta.url)));
  expect(dashboard).toBe(sdk);
});
