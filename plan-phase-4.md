# Plan d'implémentation : phase 4, affichage côté CLI

> Phase 4 de `tranche-verticale.md`. `design-doc.md` (révision 1) fait foi : il est mis à jour à l'étape 1, avant le code.

## Contexte

Les règles `MEM001` à `MEM003` sont écrites et testées dans le core (phase 3), mais elles ne sont pas actives : elles sont dans `MEM_RULES`, hors de `RULES`. Le CLI ne les affiche donc pas encore. Décisions prises pour cette phase :

1. **Les règles sont activées dès la phase 4.** On ne peut prouver l'affichage qu'en passant par le vrai CLI, et donc par `RULES`. L'activation remonte de la phase 5 à la phase 4.
2. **Le texte cité est nettoyé dans les règles**, pas dans le formateur. Chaque règle qui recopie du texte du fichier (un titre, un chemin d'import) le rend affichable avant de l'insérer dans son message. Le rapport reste un simple rendu.
3. **Les exemples accentués sont gardés** dans les messages de `MEM003` (`'Vérification'`, `'Commandes'`). La sortie est en UTF-8.
4. **La position 1:1 est gardée** pour `MEM001` et `MEM003`, qui signalent un défaut du fichier entier.
5. **`SCHEMA_VERSION` reste à `1`.** Ajouter des règles ne change pas la forme du JSON.

### Ce que la sonde a montré

Le rendu des règles MEM a été essayé sur le core compilé, avant ce plan :

- le JSON est correct, et le tri est stable (`MEM003` : commandes, architecture, vérification, toutes en 1:1) ;
- **un titre setext sur plusieurs lignes** (`First line` / `second line` / `===`) donne un message `MEM002` qui contient un saut de ligne, et casse le format texte, qui suppose un diagnostic par ligne ;
- **un caractère de contrôle dans un titre** (`ESC [31m`) est recopié tel quel dans la sortie texte, et colore le terminal. `CMD002` a déjà le même défaut avec un chemin d'import ;
- une fixture sans les trois sections (`# Project` / `See @README.md`) rend le code `1` par défaut, à cause des trois `MEM003` en `error`.

## Nettoyage du texte cité

Un nouveau module du core, `packages/core/src/printable.ts`, sans dépendance :

```ts
/**
 * Rend un texte tiré du fichier analysé affichable sur une seule ligne de rapport.
 * - Sauts de ligne et tabulations : chaque suite devient une espace.
 * - Autres caractères de contrôle (C0, DEL, C1) : forme visible `\xHH`.
 * - Contrôles bidirectionnels (U+061C, U+200E, U+200F, U+202A à U+202E, U+2066 à U+2069) :
 *   forme visible `\uHHHH`, pour qu'un texte ne puisse pas se réordonner à l'affichage.
 */
export function printable(text: string): string;
```

- Les chiffres hexadécimaux sont en majuscules, sur 2 ou 4 positions : la sortie reste déterministe.
- Ni `Intl` ni `toLocale*` (invariant 5) : des expressions régulières et `charCodeAt` suffisent.
- La fonction est exportée par `packages/core/src/index.ts`, pour que ses tests et d'éventuelles règles futures l'utilisent.

Elle est appliquée :

- **`MEM002`** : au texte du titre, **après** le contrôle de secret et le test du titre vide. Le secret est cherché dans le texte brut, sinon un nettoyage pourrait le rendre méconnaissable et le laisser passer (invariant 7) ;
- **`CMD002`** : au jeton (`@${token}`) et à la cible (`target`). Pour un chemin ordinaire, rien ne change, et les snapshots existants restent identiques.

`MEM001` et `MEM003` ne citent rien du fichier : leurs messages restent tels quels.

## Activation

- `packages/core/src/rules/index.ts` : `RULES = [cmd001, cmd002, cmd003, sec001, mem001, mem002, mem003]`. **`MEM_RULES` est supprimé**, et son export retiré de `packages/core/src/index.ts`. Une seule liste de règles reste, et le core est publié sans garantie semver.
- `packages/core/test/rules.test.ts` : le test « keeps the MEM rules out of the active rules until phase 5 » est retiré, et `ALL_RULES` redevient `RULES`.
- `test/dogfood.test.ts` : le test « the MEM rules, not yet active… » est retiré. Le premier test, qui exige zéro diagnostic sous `--fail-on warn`, couvre désormais les règles MEM.
- `test/rules-coverage.test.ts` exige alors, pour chaque règle MEM, son fichier de tests du core (déjà là) et son identifiant dans `packages/cli/test/scan.test.ts` (ajouté plus bas).

### Conséquence sur les codes de sortie

`MEM003` est en `error` : tout CLAUDE.md sans section de commandes, d'architecture ou de vérification rend le code `1` par défaut, sans `--fail-on warn`, et aucune option ne permet de baisser une sévérité. C'est voulu, et la section 3.1 du design doc le dit.

## Tests du CLI existants

### Principe : une structure ajoutée en fin de fixture

Un helper dans `packages/cli/test/helpers.ts` :

```ts
/** Choix des tests : les trois sections attendues par MEM003, chacune avec du contenu. */
export const STRUCTURE = "\n## Commands\n\n- pnpm test\n\n## Architecture\n\n- core and cli\n\n## Testing\n\n- pnpm verify\n";

/** Ajoute STRUCTURE en fin de contenu, avec les fins de ligne du contenu (LF ou CRLF). */
export function withStructure(content: string): string;
```

- La structure est ajoutée **à la fin** : les lignes et colonnes des diagnostics existants ne bougent pas.
- Chaque section a du contenu, pour ne pas déclencher `MEM002`. Un titre de niveau 1 suivi de la structure n'est pas vide non plus, puisque ses sous-sections en font partie.
- Résultat attendu : **les 10 snapshots existants restent identiques à l'octet près.** C'est la preuve que l'activation ne change rien à la sortie des règles `CMD` et `SEC`. Aucun `pnpm vitest run -u` sur ces snapshots.

### Tests qui reçoivent la structure

Ceux qui vérifient un code `0`, une sortie exacte, un nombre de diagnostics ou un tableau complet :

| Test | Assertion qui casserait sans la structure |
|---|---|
| healthy repository | code `0` et snapshot |
| 201-line CLAUDE.md | code `0` par défaut et snapshots |
| broken import | snapshots |
| broken import inside code | `0 problems` exact |
| both are scanned (les deux fichiers) | snapshot |
| copied file tree (`CMD003`) | snapshot |
| clear-text secret (`SEC001`) | snapshots |
| accepts a file argument | code `0` |
| lints a file whatever its name | sortie exacte |
| scans several directories (les trois fichiers) | snapshot |
| scans a file reached twice only once | `toHaveLength(1)` |
| reports each directory without CLAUDE.md | code `0` et sortie exacte |
| shows paths outside the working directory | `1 problem` |
| does not check the case of the path (Windows) | tableau complet |
| reads CRLF files through the CLI | tableau complet ; structure en CRLF |
| strips the UTF-8 BOM | tableau complet |

Ne changent pas, puisque leur assertion tient déjà : exact case of import targets (`toContain`), accepts a path argument (code `1`), no CLAUDE.md, missing path, validates every path, reads `.claude/CLAUDE.md` alone (fichiers seulement), ignores a directory named CLAUDE.md, is deterministic. Ce dernier gagne même à voir les diagnostics MEM.

## Nouveaux cas de bout en bout

Un bloc `describe("MEM rules (phase 4)")` dans `packages/cli/test/scan.test.ts`, avec snapshots texte et JSON :

- **`MEM001`** : un CLAUDE.md de 4 194 305 octets qui contient la structure, puis un paragraphe d'une seule ligne (pas de `CMD001`). Code `0` par défaut, `1` sous `--fail-on warn`. Le fichier de 4 Mio est écrit dans le dossier temporaire par `createRepo`. Si le test dépasse le délai par défaut de Vitest, il reçoit un délai explicite.
- **`MEM002`** :
  - une section `## Setup` vide, plus la structure : un `warn`, code `0` par défaut, `1` sous `--fail-on warn` ;
  - dans la même fixture, un titre setext sur deux lignes et un titre qui contient `ESC` (assemblé à l'exécution par `String.fromCharCode(27)`, jamais écrit littéralement dans le dépôt). Le snapshot texte montre un diagnostic par ligne, avec `\x1B` visible.
- **`MEM003`** : un CLAUDE.md avec `## Commands` et `## Architecture` remplis, sans section de vérification : un `error`, code `1` par défaut. Le message contient `'Vérification'`, ce qui prouve la sortie UTF-8 de bout en bout.

## Tests du core

- **`packages/core/test/printable.test.ts`** (nouveau) :
  - texte ordinaire et texte accentué inchangés ;
  - `\n`, `\r\n`, `\t` et leurs suites : une seule espace ;
  - `ESC`, `NUL`, `DEL` et un C1 (`U+009B`) : `\x1B`, `\x00`, `\x7F`, `\x9B` ;
  - `U+202E` et `U+2066` : `‮` et `⁦`.
- **`mem002.test.ts`** :
  - titre setext sur deux lignes : le message tient sur une ligne ;
  - titre avec `ESC` : forme visible ;
  - le test du secret garde son assertion : `(redacted)`, valeur absente.
- **`cmd002.test.ts`** : un chemin d'import qui contient `ESC` est cité sous sa forme visible.

## Dogfooding : le `CLAUDE.md` du dépôt

Une fois les règles actives, le `CLAUDE.md` du dépôt doit passer sous `--fail-on warn`. Seul `MEM003` le signale aujourd'hui : il n'a pas de section de vérification.

- Ajouter une section **`## Vérification`**, après `## Commandes`. Les puces qui parlent de vérification y passent depuis `## Commandes` :
  - `pnpm verify` à lancer avant chaque commit ;
  - un seul fichier de test, ou un test par nom ;
  - la mise à jour des snapshots, uniquement si le changement de sortie est voulu.

  `## Commandes` garde l'installation, les quatre commandes de base, le binaire compilé et la remarque sur OneDrive.
- Mettre à jour la ligne « Travail en cours » : les règles MEM sont actives. Il reste la phase 5 (enrichissement des fixtures).
- Contraintes : moins de 200 lignes, aucune section vide, aucun import cassé.

## Documentation

- **`design-doc.md`** :
  - section 3.1 : `MEM003` en `error` rend le code `1` par défaut, et aucune option ne baisse une sévérité ;
  - section 3.6 : règles actives depuis la phase 4 ; le texte cité est nettoyé par `printable` dans les règles ; positions et exemples accentués gardés ;
  - section 6, gate 2 : les fixtures saines contiennent les trois sections attendues par `MEM003` ;
  - section 9 : une ligne de journal.
- **`README.md`** : les trois règles MEM dans le tableau des règles (identifiant, sévérité, ce qu'elles signalent).
- **`tranche-verticale.md`** :
  - phase 3 : la note « Activation reportée à la phase 5 » devient « activée en phase 4 » ;
  - phase 4 : points tranchés (activation, nettoyage dans les règles, exemples accentués, position 1:1) ;
  - phase 5 : il reste l'enrichissement des fixtures (cas sains et fautifs par règle, CRLF de bout en bout, cas limites) et la mise à jour des gates 2 et 4. Le dogfooding et le cas CLI par règle sont faits.

## Étapes

1. **Documentation d'abord** : `design-doc.md` et `tranche-verticale.md`.
2. **`printable.ts`** et ses tests, puis application dans `mem002.ts` et `cmd002.ts`, avec leurs tests.
3. **Activation** : `RULES`, suppression de `MEM_RULES`, `rules.test.ts`, `test/dogfood.test.ts`.
4. **Helper `withStructure`**, puis adaptation des tests du CLI. Lancer `pnpm vitest run packages/cli` **sans `-u`** : les 10 snapshots existants doivent passer tels quels.
5. **Nouveaux cas MEM** dans `scan.test.ts`. Leurs snapshots sont écrits au premier passage, puis relus un à un.
6. **`CLAUDE.md`** (section de vérification, ligne « Travail en cours ») et **`README.md`**.
7. **`pnpm verify`.**

## Fichiers touchés

- `packages/core/src/printable.ts` (nouveau), `packages/core/src/index.ts`.
- `packages/core/src/rules/index.ts`, `mem002.ts`, `cmd002.ts`.
- `packages/core/test/printable.test.ts` (nouveau), `mem002.test.ts`, `cmd002.test.ts`, `rules.test.ts`.
- `packages/cli/test/helpers.ts`, `packages/cli/test/scan.test.ts`, son fichier de snapshots (ajouts seulement).
- `test/dogfood.test.ts`.
- `CLAUDE.md`, `README.md`, `design-doc.md`, `tranche-verticale.md`.
- Aucun code source du CLI, aucune config, aucun garde-fou (ESLint, tsconfig, tests d'architecture).

## Invariants à surveiller

- **Invariant 5 :** `printable` n'utilise ni `Intl` ni `toLocale*`, et sa sortie ne dépend pas de la plateforme.
- **Invariant 7 :** le secret est cherché avant le nettoyage. Le faux jeton et le caractère `ESC` des tests sont assemblés à l'exécution.
- **Invariant 8 :** `SCHEMA_VERSION` reste à `1`, et `packages/core/test/report.test.ts` ne change pas.
- **Messages en anglais**, commentaires et documentation en français.

## Vérification

```powershell
pnpm vitest run packages/core/test packages/cli/test
```

```powershell
pnpm verify
```

Attendu :

- tout est vert, et les 10 snapshots existants sont inchangés ; seuls les snapshots des cas MEM sont nouveaux ;
- le scan du dépôt rend `0 problems` sous `--fail-on warn`, règles MEM comprises ;
- `node packages/cli/dist/index.js scan <fixture>` affiche, en texte, un diagnostic par ligne, sans caractère de contrôle brut.
