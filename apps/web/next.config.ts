import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Local dev: share one .env at the repo root with the worker. Production sets env in Docker Compose.
const rootEnv = path.join(__dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (see infra/docker/web.Dockerfile).
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@engage/core", "@engage/db"],
  serverExternalPackages: ["bullmq", "ioredis", "postgres"],
  cacheComponents: true,
  partialPrefetching: true,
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
