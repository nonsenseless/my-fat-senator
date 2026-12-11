/// <reference types="vitest" />
/// <reference types="vite/client" />

import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    globals: true,
    environment: "happy-dom",
    setupFiles: ["./test/setup-test-env.ts"],
    // lib has no test runner of its own; its tests run here.
    include: ["**/*.test.{ts,tsx}", "../../lib/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/build/**", "cypress/**"],
  },
});
