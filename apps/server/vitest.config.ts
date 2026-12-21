import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**"],
    setupFiles: ["./vitest.setup.ts"],
    // クラウドDB(Neon等)への初回クエリはコールドスタートで時間がかかることがあるため余裕を持たせる
    testTimeout: 15000,
  },
});
