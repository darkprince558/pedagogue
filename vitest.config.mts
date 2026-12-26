import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 30_000, // the randomised maths tests are slow on a busy machine
    include: ["tests/**/*.test.ts"],
    env: {
      DATABASE_PATH: ":memory:",
      FREE_DAILY_TURNS: "3",
      SIGNED_IN_DAILY_TURNS: "5",
      ANON_IP_MULTIPLIER: "2",
      SPECULATIVE_MULTIPLIER: "2",
      GLOBAL_DAILY_LLM_CALLS: "0",
      OPENAI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
  },
});
