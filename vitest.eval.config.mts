import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Real-model red-team / persona eval. Reads keys from .env.local; skips when none are set.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    testTimeout: 60_000,
    env: { ...loadEnv("", process.cwd(), ""), DATABASE_PATH: ":memory:" },
  },
});
