import { defineConfig } from "vitest/config";

// Fork tests each start an anvil fork of Sepolia over the public RPC. Run in parallel they overload it and time out at
// the 5 s default, so they run one file at a time with longer timeouts. Unit tests stay parallel.
const FORK = "test/**/*.fork.test.ts";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["test/**/*.test.ts"], exclude: [FORK] } },
      {
        test: {
          name: "fork",
          include: [FORK],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
