import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadLocalEnvIfPresent } from "./src/db/connection";

loadLocalEnvIfPresent();

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: [
        "src/lib/connectors/*.ts",
        "src/lib/sync/*.ts",
        "src/lib/wellbeing/density-signal.ts",
        "src/lib/export/excel-builder.ts",
        "src/lib/oauth/token-manager.ts",
        "src/lib/crypto.ts",
      ],
      thresholds: {
        lines: 80, statements: 80, functions: 80, branches: 80,
        "src/lib/connectors/*.ts": { lines: 80 },
        "src/lib/{oauth/token-manager,crypto}.ts": { lines: 80 },
      },
    },
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
