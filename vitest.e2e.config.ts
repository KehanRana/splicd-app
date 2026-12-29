import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";
import base from "./vitest.config";

// Live tests against a real Supabase project. Uses .env.e2e.local if present (e.g. a separate
// test project), otherwise .env.local. Variables already set in the shell win.
for (const file of [".env.e2e.local", ".env.local"]) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

export default defineConfig({
  ...base,
  test: {
    include: ["e2e/**/*.e2e.test.ts"],
    globalSetup: ["e2e/global-setup.ts"],
    // Files share the test visitor's rate-limit counters, so run them one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
