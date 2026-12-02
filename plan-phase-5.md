# Plan d'implémentation : phase 5, fixtures, snapshots et dogfooding

> Phase 5 de `tranche-verticale.md`, la dernière de la tranche. `design-doc.md` (révision 1) fait foi : il est mis à jour à l'étape 1, avant le code.

## Contexte

La phase 4 a activé les règles `MEM001` à `MEM003`, leur a donné un cas fautif de bout en bout chacune et a fait passer le `CLAUDE.md` du dépôt sous `--fail-on warn`. Il reste à :

- prouver chaque règle MEM **de bout en bout** sur une fixture saine et sur une fixture fautive ;
- prouver CRLF et les cas limites en passant par la vraie lecture disque ;
- figer les limites assumées par des tests ;
- empêcher qu'un snapshot soit écrit sans être relu.

Décisions prises :

1. **Un cas sain par règle MEM dans le CLI**, en plus du cas « healthy repository ».
2. **BOM et `MEM001` : la limite est figée par un test.** Le CLI retire le BOM avant l'analyse. La taille mesurée est donc celle du contenu, pas celle du disque, et la règle ne change pas.
3. **Limites de `MEM003` documentées par des tests**, pas traitées : sections réparties entre `CLAUDE.md` et `.claude/CLAUDE.md`, et CLAUDE.md qui ne fait qu'importer.
4. **Le vocabulaire de `MEM003` ne change pas** (`SECTION_KEYWORDS`).
5. **`scan.test.ts` n'est pas découpé** : `test/rules-coverage.test.ts` reste tel quel.
6. **`pnpm verify` refuse d'écrire un snapshot.** Un snapshot absent fait échouer la vérification, au lieu d'être écrit sans rien dire.

## Snapshots : écriture interdite dans `pnpm verify`

Aujourd'hui, `vitest run` écrit sans rien dire tout snapshot qui n'existe pas encore : un cas ajouté sans relecture passe au vert. Vitest 5 accepte `--update=none`, qui interdit toute écriture, comme sur une CI.

- **`package.json` (racine)** : dans le script `verify`, `pnpm test` devient `vitest run --update=none`. Le script `test` ne change pas : en développement, `pnpm test` continue d'écrire les nouveaux snapshots, qu'on relit avant `pnpm verify`.
- **`test/packages.test.ts`** : un nouveau test vérifie que le script `verify` de la racine contient `vitest run --update=none`. Sans lui, le garde-fou pourrait disparaître sans bruit.
- **Façon de faire, à écrire dans `CLAUDE.md`** :
  - `pnpm vitest run --update=new` écrit seulement les snapshots nouveaux, sans toucher aux existants ;
  - on les relit dans le diff ;
  - `pnpm verify` échoue ensuite si un snapshot manque.
- **Snapshots obsolètes :** contrairement à ce que prévoyait ce plan, Vitest 5 échoue aussi en mode `none` sur un snapshot obsolète (« Obsolete snapshots found when no snapshot update is expected »). La preuve de l'étape 6 l'a montré. Il n'y a donc pas de limite à traiter.

Ce sont des modifications de garde-fous (le script `verify` et un test des manifestes). Elles sont couvertes par la décision 6.

## Nouveaux cas de bout en bout

Tous vont dans `packages/cli/test/scan.test.ts`, en nouveaux blocs `describe`. Les fixtures sont générées par `createRepo`. Les faux secrets et les caractères de contrôle sont assemblés à l'exécution.

### Helper pour les fichiers de 4 Mio

Dans `packages/cli/test/helpers.ts` :

```ts
/**
 * CLAUDE.md de `bytes` octets UTF-8 exactement : un titre, un seul paragraphe d'une ligne
 * (pas de CMD001), puis STRUCTURE. `eol` choisit les fins de ligne.
 */
export function sizedFile(bytes: number, eol: "\n" | "\r\n" = "\n"): string;
```

Le cas fautif de la phase 4 passe par ce helper. Son snapshot ne doit pas changer.

### Cas sains, un par règle : `describe("MEM rules: healthy fixtures (phase 5)")`

Chacun attend le code `0` sous `--fail-on warn` et la sortie exacte `0 problems (0 errors, 0 warnings) in 1 file`.

- **`MEM001`** : `sizedFile(4 194 304)`, exactement la limite. Le cas reçoit un délai explicite.
- **`MEM002`** : des sections imbriquées où chaque section a du contenu, directement ou par ses sous-sections. On y trouve aussi un bloc de code seul, un bloc `<details>` seul, un titre dans une citation et un titre dans une liste (ignorés), et un frontmatter.
- **`MEM003`** : les trois sections en français, avec accents (`## Commandes`, `## Conception`, `## Vérification`), chacune avec du contenu.

### CRLF de bout en bout : `describe("MEM rules: CRLF (phase 5)")`

Les assertions portent sur les diagnostics du JSON (règle, ligne, colonne), sans snapshot.

- **`MEM001`** : un fichier en CRLF de 4 194 305 octets, qui ferait moins de 4 Mio en LF. Il est signalé, ce qui prouve que `\r\n` compte pour 2 octets sur un vrai fichier.
- **`MEM002`** : une section vide au milieu d'un fichier CRLF, signalée à la bonne ligne et en colonne 1.
- **`MEM003`** :
  - un fichier CRLF qui contient les trois sections : rien ;
  - le même sans section de vérification : un seul `MEM003`, en 1:1.

### Cas limites : `describe("MEM rules: edge cases (phase 5)")`

- **Secret dans un titre**, le cas le plus important (invariant 7) : `## Token <faux jeton>` sans contenu.
  - On attend `SEC001` et `MEM002`, avec `(redacted)` dans le message de `MEM002`.
  - Ni la sortie texte ni la sortie JSON ne contiennent le jeton.
  - Snapshots texte et JSON.
- **Frontmatter suivi d'un titre vide** : seul le vrai titre est signalé, à sa vraie ligne.
- **Titres qui ne comptent pas pour `MEM003`** : `## Tests` dans une citation, `## Commands` dans un bloc de code. Les catégories correspondantes sont signalées.
- **Contrôle bidirectionnel dans un chemin d'import** (`CMD002`) : U+202E apparaît sous la forme `‮` dans la sortie texte, et le caractère brut n'y est pas.

### Limites assumées : `describe("MEM rules: known limits (phase 5)")`

Chaque test commence par un commentaire qui renvoie à la section 3.6 du design doc et dit que le comportement est voulu pour la v1.

- **Sections réparties** : `CLAUDE.md` contient commandes et architecture, `.claude/CLAUDE.md` contient la vérification. On attend un `MEM003` sur chacun des deux fichiers, pour les catégories qui y manquent, et le code `1`.
- **CLAUDE.md qui ne fait qu'importer** : `CLAUDE.md` contient `@docs/agent.md`, et ce fichier, qui existe, contient les trois sections. On attend trois `MEM003` sur `CLAUDE.md`, aucun `CMD002`, et le code `1`.
- **BOM et `MEM001`** : sur le disque, un BOM suivi de 4 194 304 octets de contenu, soit 4 194 307 octets. Aucun `MEM001` n'est attendu : la taille mesurée est celle du contenu sans BOM.

### Coût en temps

Les fichiers de 4 Mio sont les plus coûteux : la phase 4 a déjà demandé un délai de 60 s pour trois scans. Chaque nouveau cas de 4 Mio ne lance qu'**un** scan, en JSON. Il y en a trois : sain, CRLF et BOM. On mesure la durée totale de `pnpm test`. Si elle dépasse nettement les 9 s actuels, on regroupe ces cas.

## Documentation

- **`design-doc.md`** :
  - section 3.6 : les limites assumées de `MEM003` et la limite du BOM pour `MEM001` sont figées par des tests ;
  - section 6, gate 2 : chaque règle MEM a une fixture saine et une fixture fautive de bout en bout, CRLF compris ;
  - section 6, gate 4 : `MEM001` à `MEM003` passent sur leurs fixtures, et le snapshot d'un titre qui contient un secret ne contient pas sa valeur ;
  - section 6, gate 3 ou 5 : `pnpm verify` refuse d'écrire un snapshot (`--update=none`), et `test/packages.test.ts` le vérifie ;
  - section 8, verdict : la tranche MEM est livrée ;
  - section 9 : une ligne de journal.
- **`tranche-verticale.md`** : la phase 5 est marquée comme tranchée, avec une courte conclusion de la tranche (ce qui est prouvé, et les limites qui restent).
- **`CLAUDE.md`** :
  - section Vérification : `pnpm verify` n'écrit aucun snapshot ; `pnpm vitest run --update=new` pour en ajouter, puis les relire ;
  - la ligne « Travail en cours » est retirée ;
  - contraintes inchangées : moins de 200 lignes, aucune section vide, aucun import cassé.
- **`README.md`** : rien, sauf s'il décrit `pnpm verify` (à vérifier pendant l'implémentation).

## Étapes

1. **Documentation d'abord** : `design-doc.md` et `tranche-verticale.md`.
2. **Garde-fou des snapshots** : script `verify` et test dans `test/packages.test.ts`.
3. **Helper `sizedFile`**, puis réécriture du cas fautif `MEM001` avec ce helper. Son snapshot ne change pas (lancement avec `--update=none`).
4. **Nouveaux cas** : sains, CRLF, limites assumées, cas limites. Les nouveaux snapshots sont écrits par `pnpm vitest run --update=new`, puis relus un à un dans le diff.
5. **`CLAUDE.md`.**
6. **`pnpm verify`**, puis la preuve que le garde-fou mord (voir plus bas).

## Fichiers touchés

- `package.json` (script `verify`), `test/packages.test.ts`.
- `packages/cli/test/helpers.ts`, `packages/cli/test/scan.test.ts`, son fichier de snapshots (ajouts seulement).
- `design-doc.md`, `tranche-verticale.md`, `CLAUDE.md`.
- Aucun code source du core ni du CLI, aucune règle, aucune autre config. `test/rules-coverage.test.ts` est inchangé.

## Invariants à surveiller

- **Invariant 7 :** le faux jeton du titre est assemblé à l'exécution. Le test vérifie qu'il est absent des sorties texte et JSON.
- **Invariant 8 :** `SCHEMA_VERSION` reste à `1`.
- **Snapshots existants** : aucun ne change. Les seuls ajouts sont ceux des nouveaux cas.
- **Fixtures** : jamais un CLAUDE.md versionné dans un sous-dossier.

## Vérification

```powershell
pnpm vitest run packages/cli/test --update=none
```

```powershell
pnpm verify
```

Attendu : tout est vert, le scan du dépôt rend `0 problems`, et le fichier de snapshots ne contient que des ajouts.

**Preuve que le garde-fou mord :** on retire temporairement un snapshot du fichier `.snap`, puis on lance `pnpm verify`. La vérification doit échouer, sans réécrire le snapshot. On restaure ensuite le fichier avec `git checkout`. Cette preuve est manuelle et n'est pas commitée.
