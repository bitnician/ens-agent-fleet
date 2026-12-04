import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: the dashboard is plain files, every read goes from the browser to a public RPC.
  output: "export",
  // GitHub Pages serves the site under /<repo>/: the Pages build sets PAGES_BASE_PATH, local dev leaves it empty.
  basePath: process.env.PAGES_BASE_PATH || "",
  // agents/index.html instead of agents.html: static hosts serve /agents/ without rewrites.
  trailingSlash: true,
  // @fleet/sdk ships TypeScript source and imports deployments/<chain>.json from the repo root.
  transpilePackages: ["@fleet/sdk"],
  // Next writes AGENTS.md into the app otherwise.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Webpack, not Turbopack: the SDK's ESM imports name the compiled file ("./abi.js") and only webpack can map them
  // to the TypeScript source (Turbopack ignores extensionAlias in Next 16.5).
  webpack: (config) => {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
