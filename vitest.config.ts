import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadLocalEnvIfPresent } from "./src/db/connection";

loadLocalEnvIfPresent();

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
