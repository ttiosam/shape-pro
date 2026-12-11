import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./setup/global.ts"],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
