# Plan d'implémentation : phase 1, lecture des fichiers

> Phase 1 de `tranche-verticale.md`. `design-doc.md` (révision 1) fait foi : il est mis à jour à l'étape 1, avant le code.

## Contexte

La lecture existe déjà, mais `claudoscope scan` n'accepte qu'**un seul dossier**. Décisions prises :

1. Un **fichier** peut être passé en paramètre, pas seulement un dossier.
2. **Plusieurs chemins** sont acceptés.
3. Les **erreurs de lecture** sont reformulées, au lieu du message brut de Node.

La question de l'encodage (contenu qui n'est pas en UTF-8 valide) et d'une limite de taille n'est pas tranchée. Le comportement actuel est gardé : lecture en UTF-8 sans erreur, aucune limite.

Le core ne change pas. Tout se passe dans `packages/cli`.

## Comportement visé

### Commande

```
claudoscope scan [path...] [--format text|json] [--fail-on error|warn]
```

- Sans chemin, la commande analyse `.`.
- **Un dossier** : on y découvre `CLAUDE.md` et `.claude/CLAUDE.md`, avec la casse exacte (inchangé).
- **Un fichier** : il est analysé **quel que soit son nom**, sur le modèle d'ESLint (choix du projet). Celui qui le passe explicitement sait ce qu'il fait.
- **Validation d'abord, analyse ensuite.** Tous les chemins sont vérifiés avant de lire quoi que ce soit. Un seul chemin introuvable donne le code `2`, rien sur stdout. Le rapport est entier ou absent, jamais partiel.
- **Doublons** : un fichier atteint deux fois (`scan . CLAUDE.md`) n'est analysé qu'une fois. La clé est le chemin réel (`realpathSync.native`), qui donne la vraie casse sous Windows et suit les liens symboliques.
- **Dossier sans CLAUDE.md** : une ligne sur stderr par dossier concerné (`no CLAUDE.md found in <path>`). Le code dépend des diagnostics des autres chemins, et vaut `0` si aucun fichier n'est trouvé.

### Chemins affichés

- Tous les chemins du rapport (`files`, `finding.file`, cibles dans les messages de `CMD002`) sont **relatifs au répertoire de travail**, avec des `/`. Exemples : `CLAUDE.md`, `docs/agent.md`, `../autre/CLAUDE.md`.
- Sous Windows, un fichier sur un autre lecteur ne peut pas être relatif : son chemin absolu est affiché, avec des `/`.
- *Pourquoi* : avec plusieurs chemins, un chemin relatif à chaque dossier analysé serait ambigu (deux `CLAUDE.md`). Pour un scan sans argument, rien ne change : les snapshots actuels restent valables.

### Imports (`existingPaths`)

- Le core résout déjà chaque import depuis le dossier du fichier qui le contient (`resolveRelative(dirnameOf(file.path), …)`). Avec des chemins relatifs au répertoire de travail, ses cibles le sont aussi. **Aucun changement dans le core.**
- Le CLI vérifie chaque cible **depuis le dossier du fichier importateur** : `collectImportTargets([file])` fichier par fichier, puis `fileExistsExactCase(dossierDuFichier, cibleRelativeAuDossier)`.
- *Pourquoi depuis ce dossier* : la casse n'est vérifiée que sur les segments écrits dans l'import, jamais sur le préfixe tapé par l'utilisateur en argument. `scan Docs` sur un dossier `docs` ne fait donc pas échouer les imports sous Windows. C'est aussi la règle de la doc : un import se résout depuis le fichier qui le contient.

### Erreurs reformulées (messages en anglais)

| Cas | Message | Code |
|---|---|---|
| Chemin introuvable | `claudoscope: path not found: <arg>` (inchangé) | 2 |
| Ni fichier ni dossier | `claudoscope: not a file or directory: <arg>` | 2 |
| Lecture impossible | `claudoscope: cannot read <path>: <raison>` | 2 |

Raisons, d'après `error.code` :

| Code Node | Raison affichée |
|---|---|
| `EACCES`, `EPERM` | `permission denied` |
| `EBUSY` | `file is locked by another process` (cas fréquent sous OneDrive) |
| `ENOENT` | `file disappeared during the scan` |
| `EISDIR` | `is a directory` |
| `EMFILE`, `ENFILE` | `too many open files` |
| `ELOOP` | `too many symbolic links` |
| Autre code | `unexpected error (<CODE>)` |
| Pas de code | `unexpected error` |

Le message brut de Node n'est plus affiché. Il contient souvent des chemins absolus et du texte système, et dépend de la plateforme.

## Étapes

1. **Documentation d'abord**
   - `design-doc.md` :
     - section 3.1 : `scan [chemin...]`, fichiers acceptés, validation avant analyse, chemins relatifs au répertoire de travail, erreurs reformulées ;
     - section 9 : une ligne de journal.
   - `README.md` : ligne d'usage.
   - `tranche-verticale.md` : entrée de la phase 1.

2. **`packages/cli/src/fs-errors.ts`** (nouveau)
   - `describeFsError(error: unknown): string`, la table ci-dessus.
   - Fonction pure, testable sans provoquer de vraie erreur disque.

3. **`packages/cli/src/discover.ts`**
   - Garder `CLAUDE_MD_LOCATIONS` et `fileExistsExactCase`.
   - Remplacer `readClaudeFiles(root)` par :
     - `resolveInputs(cwd, args)` : valide chaque argument (`statSync`) et retourne soit une erreur d'usage, soit la liste ordonnée des fichiers à lire (chemin absolu et chemin affiché), avec les doublons retirés et les dossiers vides notés.
     - `readSources(inputs)` : lit chaque fichier (UTF-8, retrait du BOM). En cas d'échec, lève une erreur typée `ReadError(path, cause)`.
     - `findExistingImports(cwd, files)` : la vérification des imports fichier par fichier décrite plus haut. Elle retourne `existingPaths`.
   - Un helper `toDisplayPath(cwd, absolute)` : `relative` puis `/`, ou le chemin absolu si `relative` en renvoie un (autre lecteur).

4. **`packages/cli/src/main.ts`**
   - `positionals` : la commande, puis **tous** les chemins (`["."]` par défaut). Supprimer l'erreur `scan accepts at most one path`.
   - `scanCommand(io, paths, format, failOn)` enchaîne `resolveInputs`, `readSources`, `findExistingImports`, `scan`, puis le rendu.
   - Attraper `ReadError` pour produire `cannot read …` via `describeFsError`. Le `catch` générique de `run` passe aussi par `describeFsError`.
   - Aide : `Usage: claudoscope scan [path...] [options]`, avec une phrase qui dit que les chemins peuvent être des dossiers ou des fichiers.

5. **Tests**, détaillés plus bas.

6. **`pnpm verify`.**

## Tests

Les fixtures sont des mini-dépôts générés par `createRepo` (`packages/cli/test/helpers.ts`).

**`packages/cli/test/scan.test.ts`**, nouveau bloc `describe("reading (phase 1)")` :

| Cas | Attendu |
|---|---|
| `scan CLAUDE.md` | Code `0`, `files: ["CLAUDE.md"]` |
| `scan docs/agent.md` (nom quelconque), avec un `@guide.md` présent dans `docs/` | Analysé, aucun `CMD002` : l'import se résout depuis `docs/` |
| `scan a b`, deux dossiers avec chacun un CLAUDE.md | `files: ["a/CLAUDE.md", "b/CLAUDE.md"]`, snapshot JSON |
| `scan . CLAUDE.md` | Le fichier n'apparaît qu'une fois |
| `scan CLAUDE.md missing.md` | Code `2`, stdout vide, `path not found: missing.md` |
| `scan a b`, `b` sans CLAUDE.md | Une ligne stderr pour `b`, le rapport de `a` sur stdout |
| Répertoire de travail `sub/`, `scan ../CLAUDE.md` avec import cassé | Message avec la cible `../missing.md` |
| CLAUDE.md en **CRLF** de 201 lignes, plus un import cassé | `CMD001` ligne 201, `CMD002` à la bonne colonne |
| CLAUDE.md commençant par un **BOM**, puis `@missing.md` | `CMD002` en colonne 1, ce qui prouve le retrait du BOM |
| `.claude/CLAUDE.md` seul | `files: [".claude/CLAUDE.md"]` |
| **Dossier** nommé `CLAUDE.md` | Ignoré, `no CLAUDE.md found` |

**`packages/cli/test/fs-errors.test.ts`** (nouveau) :
- chaque code de la table donne sa raison, avec de faux objets erreur `{ code: "EACCES" }` ;
- un code inconnu et une erreur sans code ont leur repli ;
- le message brut de Node n'apparaît jamais.

**Tests existants à vérifier :**
- `accepts a path argument` et `missing path: exit 2` restent valables.
- `test/dogfood.test.ts` lance `scan <repoRoot>` avec le répertoire de travail égal à `repoRoot`. Il doit toujours voir `files: ["CLAUDE.md"]`.
- Les snapshots ne changent pas : les scans y sont lancés sans argument, depuis la racine de la fixture. Une mise à jour de snapshot (`-u`) signalerait une régression.

## Fichiers touchés

- `packages/cli/src/main.ts`, `packages/cli/src/discover.ts`, `packages/cli/src/fs-errors.ts` (nouveau).
- `packages/cli/test/scan.test.ts`, `packages/cli/test/fs-errors.test.ts` (nouveau), son snapshot.
- `design-doc.md`, `README.md`, `tranche-verticale.md`.
- Aucun fichier de `packages/core`, aucune config, aucun garde-fou (`test/architecture`, ESLint, tsconfig).

## Invariants à surveiller

- **Lecture seule** : `realpathSync`, `statSync`, `readdirSync` et `readFileSync` ne sont pas dans la liste des API interdites de `test/architecture/check.ts`. Aucune API d'écriture n'est ajoutée.
- **`process`** : seul `packages/cli/src/index.ts` y touche ; `run(argv, io)` garde son environnement injecté.
- **Déterminisme** :
  - les fichiers sont lus dans l'ordre des arguments, mais le rapport les trie (`formatJson`, `sortFindings`) ;
  - même argv et même répertoire de travail donnent une sortie identique à l'octet près.
- **Messages en anglais**, commentaires du code en français.

## Risques

- **Liens symboliques** : la déduplication par chemin réel fusionne un fichier et son lien. C'est voulu, puisque c'est le même contenu chargé par Claude Code.
- **Un même texte de cible venant de deux fichiers** est vérifié deux fois depuis des dossiers différents. Le résultat ne peut différer que dans un cas tordu de casse avec des `..` ; c'est l'union qui compte. Le risque est accepté.
- **Changement visible** : `scan <dossier>` lancé depuis un autre répertoire affiche désormais `<dossier>/CLAUDE.md` au lieu de `CLAUDE.md`. Aucun test ni snapshot actuel ne fige l'ancien affichage.

## Vérification

```powershell
pnpm vitest run packages/cli/test
```

```powershell
pnpm verify
```

Puis à la main, après le build :

```powershell
node packages/cli/dist/index.js scan CLAUDE.md design-doc.md --format json
```

Attendu : les deux fichiers dans `files`. Les diagnostics de `design-doc.md` dépendent des règles actives : `CMD001` est attendu, puisqu'il fait plus de 200 lignes.
