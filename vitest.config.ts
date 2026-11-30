import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Les tests lisent les sources du core, sans build préalable.
      "@claudoscope/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
    },
  },
  test: {
    // Des workers en threads plutôt qu'en processus : sous un dossier synchronisé
    // (OneDrive), les processus parallèles se heurtent à des verrous EBUSY sur node_modules.
    pool: "threads",
    include: ["test/**/*.test.ts", "packages/*/test/**/*.test.ts"],
  },
});
