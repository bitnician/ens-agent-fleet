import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: the dashboard is plain files, every read goes from the browser to a public RPC.
  output: "export",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
