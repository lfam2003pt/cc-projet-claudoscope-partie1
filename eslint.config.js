// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** Modules interdits partout : l'outil ne lance jamais de processus (invariant 2). */
const forbiddenEverywhere = [
  { name: "child_process", message: "Invariant 2 : aucun child_process." },
  { name: "node:child_process", message: "Invariant 2 : aucun child_process." },
];

/** Modules d'entrée/sortie interdits dans le core (invariant 1). */
const ioModules = [
  "fs",
  "fs/promises",
  "process",
  "os",
  "net",
  "http",
  "https",
  "http2",
  "dgram",
  "dns",
  "tls",
  "worker_threads",
  "cluster",
  "readline",
];
const forbiddenInCore = [
  ...forbiddenEverywhere,
  ...ioModules.flatMap((name) => [
    { name, message: "Invariant 1 : le core ne fait aucune entrée/sortie." },
    { name: `node:${name}`, message: "Invariant 1 : le core ne fait aucune entrée/sortie." },
  ]),
];

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "no-restricted-imports": ["error", { paths: forbiddenEverywhere }],
    },
  },
  {
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: forbiddenInCore,
          patterns: [
            { group: ["@claudoscope/cli", "claudoscope", "claudoscope/*"], message: "Invariant 9 : le core ne dépend d'aucune surface." },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        { name: "process", message: "Invariant 1 : le core ne lit pas l'environnement." },
        { name: "fetch", message: "Invariant 1 : le core n'accède pas au réseau." },
        { name: "Date", message: "Invariant 1 : le core ne lit pas l'horloge." },
        { name: "performance", message: "Invariant 1 : le core ne lit pas l'horloge." },
      ],
    },
  },
);
