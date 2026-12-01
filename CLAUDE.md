# claudoscope

Linter déterministe pour les fichiers qui encadrent un agent Claude Code (`CLAUDE.md` en v1), sur le modèle d'ESLint : des règles codées, un rapport, un code de sortie. Les décisions et leurs justifications sont dans `design-doc-1.md`, qui fait foi (`design-doc.md` est la version d'origine, figée). Le relire avant tout changement d'architecture ; en cas de divergence avec ce fichier, il l'emporte.

Ce fichier est lui-même analysé par `pnpm verify` et par `test/dogfood.test.ts` : il doit rester sous 200 lignes, sans arborescence recopiée, et un chemin de fichier précédé d'une arobase doit exister ou être entre backticks, sinon CMD002 le prend pour un import cassé.

## Commandes

- `pnpm install` : pnpm fournit Node 24 (`devEngines`), quel que soit le Node du poste.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- `pnpm verify` : les quatre ci-dessus, puis le scan du dépôt lui-même avec `--fail-on warn`. À lancer avant chaque commit.
- `pnpm vitest run packages/core/test/cmd002.test.ts` : un seul fichier de test.
- Snapshots : `pnpm vitest run -u`, uniquement si le changement de sortie est voulu.

## Frontières

- `packages/core` (`@claudoscope/core`) : cœur pur. Reçoit un `ScanInput` en mémoire (`files`, `existingPaths`), retourne des `Finding[]` et les rend en texte ou JSON. Une seule dépendance d'exécution : `mdast-util-from-markdown`.
- `packages/cli` (`claudoscope`, porte le `bin`) : découvre et lit les fichiers, vérifie l'existence des cibles d'import (casse exacte), appelle le core, écrit la sortie, fixe le code de sortie. `src/index.ts` est le seul fichier qui touche `process` ; `run(argv, io)` reçoit son environnement en paramètre.
- Les tests de la racine (`test/`) vérifient l'architecture, le dogfooding et les manifestes.

## Invariants (design-doc-1, section 5)

1. Le core ne fait aucune entrée/sortie : ni `fs`, ni `process`, ni réseau, ni horloge. ESLint, `"types": []` et `test/architecture.test.ts` le vérifient ; `test/barriers.test.ts` prouve que les trois barrières mordent.
2. L'outil ne modifie jamais les fichiers analysés : aucune API d'écriture dans `packages/*/src`, et aucun `child_process` nulle part (ESLint l'interdit aussi dans les tests et les scripts).
3. Chaque règle cite la doc officielle (URL, section, citation, date de relevé), ou porte une justification de sécurité écrite.
4. Un seuil vient de la doc ; sinon, c'est une constante commentée « choix du projet ».
5. Déterminisme : sortie triée sans dépendre de la locale (`compareStrings`), chemins avec `/`, aucune dépendance à l'environnement. Dans le core : ni `Math.random`, ni `Intl`, ni `localeCompare` / `toLocale*` (ESLint et test d'architecture).
6. Une règle a un identifiant stable jamais réutilisé, une sévérité, une ligne de doc, et des tests sain et fautif (`test/rules-coverage.test.ts` exige le fichier de tests et le cas CLI).
7. Le rapport ne recopie jamais la valeur d'un secret.
8. Tout changement incompatible du JSON incrémente `SCHEMA_VERSION` (`packages/core/src/report.ts`), puis le test de forme de `packages/core/test/report.test.ts`.
9. Les surfaces dépendent du core, jamais l'inverse. Toute dépendance d'exécution ajoutée est justifiée par écrit dans `design-doc-1.md`.
10. Le code passe ESLint sans erreur ; toute désactivation de règle est justifiée en commentaire.

## Ajouter une règle

1. Créer `packages/core/src/rules/<id>.ts` sur le modèle de `cmd001.ts`, avec sa `source` (`kind: "doc"` ou `kind: "security"`).
2. L'enregistrer dans `packages/core/src/rules/index.ts`.
3. Écrire `packages/core/test/<id>.test.ts` : au moins un cas sain et un cas fautif, CRLF compris.
4. Ajouter un cas CLI avec snapshot dans `packages/cli/test/scan.test.ts`.
5. Mettre à jour le tableau des règles du `README.md` et `design-doc-1.md` (y compris son journal des révisions).

## Conventions

- Messages visibles (diagnostics, aide, erreurs) en anglais : ils figent les snapshots. Commentaires et documentation en français.
- Fixtures : mini-dépôts générés dans le dossier temporaire (`createRepo`). Ne jamais versionner un CLAUDE.md dans un sous-dossier : Claude Code le chargerait comme contexte.
- Faux secrets : toujours assemblés à l'exécution par morceaux, jamais une valeur au format d'un vrai jeton dans le dépôt.
- Les deux paquets gardent la même version ; `test/packages.test.ts` le vérifie.
- Cibles : Windows et Linux. Le dépôt est développé sous Windows ; garder les tests CRLF.
