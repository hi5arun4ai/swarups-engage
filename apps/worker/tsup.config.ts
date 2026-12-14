import { defineConfig } from "tsup";

// Bundle workspace packages into the output so the Docker image needs only node_modules for npm deps.
export default defineConfig({
  entry: { main: "src/main.ts", migrate: "../../packages/db/src/migrate-cli.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: [/^@engage\//],
  clean: true,
});
