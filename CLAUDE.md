# CLAUDE.md

claudoscope est un linter déterministe pour les fichiers qui encadrent un agent Claude Code (`CLAUDE.md` en v1), sur le modèle d'ESLint.

`design-doc.md` (révision 1) fait foi : le relire avant tout changement d'architecture ou de règle. En cas de divergence avec ce fichier, il l'emporte.

Ce fichier est lui-même analysé par `pnpm verify` et `test/dogfood.test.ts`, sous `--fail-on warn`. Il doit donc rester sous 200 lignes, sans arborescence recopiée. Un chemin précédé d'une arobase doit exister ou être écrit entre backticks, sinon CMD002 le prend pour un import cassé.

## Architecture

Workspace pnpm à deux paquets. La frontière est structurelle :

- `packages/core` (`@claudoscope/core`) : cœur pur. `scan(ScanInput)` reçoit `{ files: { path, content }[], existingPaths }` en mémoire et retourne des `Finding[]` triés. `formatText` et `formatJson` les rendent. Sa seule dépendance d'exécution est `mdast-util-from-markdown`, qui sert à repérer les zones littérales (code, code inline, commentaires HTML) où les imports sont ignorés, et les titres de premier niveau hors frontmatter (`ParsedFile.headings`).
- `packages/cli` (`claudoscope`, porte le `bin`) : prend les fichiers passés en argument et découvre `CLAUDE.md` et `.claude/CLAUDE.md` dans les dossiers passés, les lit, puis appelle `collectImportTargets` du core pour savoir quelles cibles tester sur le disque. Il ne garde que celles qui existent **avec la casse exacte** depuis le dossier du fichier importateur (`fileExistsExactCase`), les passe dans `existingPaths`, puis appelle `scan`. Le core ne touche donc jamais le disque, et le résultat est identique sous Windows et sous Linux.
- `packages/cli/src/index.ts` est le seul fichier qui touche `process`. `run(argv, io)` reçoit son environnement en paramètre : les tests du CLI l'appellent directement, sans processus enfant.
- La condition d'export `claudoscope-source` (dans `tsconfig.base.json`) et l'alias de `vitest.config.ts` font lire les sources du core au typecheck et aux tests, sans build préalable. Le build (`tsc -b`) passe par les références de projet vers `dist`.
- `test/` à la racine contient les tests transverses : architecture (analyse d'AST par l'API TypeScript), barrières de la gate 3, dogfooding, manifestes et couverture des règles.

## Commandes

- `pnpm install` : pnpm télécharge Node 24 (`devEngines`), quel que soit le Node du poste.
- `pnpm lint`.
- `pnpm typecheck`.
- `pnpm test`.
- `pnpm build`.
- Binaire compilé, après build : `node packages/cli/dist/index.js scan <path> --format json`.
- Le dépôt vit sous OneDrive : Vitest tourne en `pool: "threads"` pour éviter les verrous EBUSY. Les preuves sur clone propre (gates 0 et 6, procédures dans le README) se font dans `$env:TEMP`, hors OneDrive.

## Vérification

- `pnpm verify` : les quatre commandes ci-dessus, puis le scan du dépôt lui-même avec `--fail-on warn`. À lancer avant chaque commit. Ses tests tournent avec `--update=none` : un snapshot absent fait échouer la vérification au lieu d'être écrit (`test/packages.test.ts` garde l'option).
- Un seul fichier de test : `pnpm vitest run packages/core/test/cmd002.test.ts`. Par nom : `pnpm vitest run -t "CMD002"`.
- Nouveaux snapshots : `pnpm vitest run --update=new`, puis les relire dans le diff avant `pnpm verify`.
- Snapshots existants : `pnpm vitest run -u`, uniquement si le changement de sortie est voulu.
- Fichiers de 4 Mio pour `MEM001` : `sizedFile` (`packages/cli/test/helpers.ts`), avec un délai explicite.
- Une fixture du CLI qui ne teste pas `MEM003` passe par `withStructure` (`packages/cli/test/helpers.ts`), qui ajoute en fin de fichier les trois sections attendues.

## Invariants et leurs garde-fous

Les invariants de la section 5 du design doc sont vérifiés par la machine. Une modification qui en viole un fait échouer `pnpm verify`.

- Core sans E/S (ni module Node intégré, ni `process`, `Date`, `fetch`) : ESLint, `"types": []` dans `packages/core/tsconfig.json` et `test/architecture/check.ts`. `test/barriers.test.ts` prouve que les trois barrières mordent.
- Lecture seule : aucune API d'écriture disque dans `packages/*/src`, aucun `child_process` nulle part. Les écritures sont permises dans les helpers de test uniquement.
- Déterminisme : tri avec `compareStrings` (jamais `localeCompare`), chemins avec `/`. Dans le core, ni `Math.random`, ni `Intl`, ni `toLocale*`.
- Chaque règle porte une `source` : citation de la doc officielle (`url`, `section`, `citation`, `retrievedOn`) ou `kind: "security"` avec une justification. Sans source, pas de règle.
- Un seuil qui ne vient pas de la doc est une constante exportée, commentée « choix du projet ».
- Un identifiant de règle n'est jamais réutilisé, même après retrait.
- Le rapport ne recopie jamais la valeur d'un secret.
- Tout changement incompatible du JSON incrémente `SCHEMA_VERSION` (`packages/core/src/report.ts`) ; `packages/core/test/report.test.ts` fige la forme.
- Le core et le CLI gardent la même version, et le core une seule dépendance (`test/packages.test.ts`). Toute dépendance d'exécution ajoutée se justifie par écrit dans le design doc.

## Ajouter une règle

1. Créer `packages/core/src/rules/<id>.ts` sur le modèle de `cmd001.ts`, puis l'enregistrer dans `packages/core/src/rules/index.ts`.
2. Écrire `packages/core/test/<id>.test.ts`, avec au moins un cas sain et un cas fautif, CRLF compris.
3. Ajouter un cas de bout en bout, avec snapshot, dans `packages/cli/test/scan.test.ts`. `test/rules-coverage.test.ts` exige ces deux fichiers.
4. `packages/core/test/rules.test.ts` n'accepte que les préfixes `CMD`, `SEC` et `MEM` : l'étendre pour un nouveau préfixe.
5. Mettre à jour le tableau des règles du `README.md` et le design doc (sections 3.x et journal des révisions).

Une règle qui cite du texte du fichier dans son message le fait passer par `printable` (`packages/core/src/printable.ts`) : un diagnostic tient sur une ligne, sans caractère de contrôle brut. Le secret se cherche avant, sur le texte brut.

## Conventions

- Messages visibles (diagnostics, aide, erreurs d'usage) en anglais : ils figent les snapshots. Commentaires du code, messages ESLint internes et documentation en français.
- Fixtures : mini-dépôts générés dans le dossier temporaire par `createRepo` (`packages/cli/test/helpers.ts`). Ne jamais versionner un CLAUDE.md dans un sous-dossier : Claude Code le chargerait comme contexte.
- Faux secrets : toujours assemblés à l'exécution par morceaux, jamais une valeur au format d'un vrai jeton dans le dépôt.
- Cibles : Windows et Linux. Le développement se fait sous Windows ; garder les tests CRLF et de casse exacte.
- Permissions de l'agent : `.claude/settings.json`. Ne pas les élargir sans accord ; une édition des garde-fous (configs, tests d'architecture) demande confirmation.
