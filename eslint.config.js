// @ts-check
import { builtinModules } from "node:module";
import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** Modules interdits partout : l'outil ne lance jamais de processus (invariant 2). */
const forbiddenEverywhere = [
  { name: "child_process", message: "Invariant 2 : aucun child_process." },
  { name: "node:child_process", message: "Invariant 2 : aucun child_process." },
];

/**
 * Tous les modules Node intégrés sont interdits dans le core (invariant 1), comme dans
 * le test d'architecture : l'éditeur et le test disent la même chose.
 */
const nodeBuiltins = builtinModules
  .flatMap((name) => (name.startsWith("node:") ? [name] : [name, `node:${name}`]))
  .filter((name) => !forbiddenEverywhere.some((entry) => entry.name === name));
const forbiddenInCore = [
  ...forbiddenEverywhere,
  ...nodeBuiltins.map((name) => ({ name, message: "Invariant 1 : le core n'importe aucun module Node intégré." })),
];

/** Propriétés qui rendent la sortie dépendante de l'environnement (invariant 5). */
const localeMessage = "Invariant 5 : aucune dépendance à la locale ; utiliser compareStrings.";
const nonDeterministicProperties = [
  { object: "Math", property: "random", message: "Invariant 5 : aucun aléatoire dans le core." },
  ...["localeCompare", "toLocaleString", "toLocaleLowerCase", "toLocaleUpperCase", "toLocaleDateString", "toLocaleTimeString"].map(
    (property) => ({ property, message: localeMessage }),
  ),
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
        { name: "crypto", message: "Invariant 5 : aucun aléatoire dans le core." },
        { name: "Intl", message: localeMessage },
      ],
      "no-restricted-properties": ["error", ...nonDeterministicProperties],
    },
  },
);
