# Plan d'implémentation : phase 3, règles MEM

> Phase 3 de `tranche-verticale.md`. `design-doc.md` (révision 1) fait foi : il est mis à jour à l'étape 1, avant le code.

## Contexte

La phase 3 écrit les règles `MEM001`, `MEM002` et `MEM003` dans le core, avec leurs tests unitaires. Décisions prises :

1. **Question 7 : les règles MEM complètent les règles `CMD` et `SEC`**, elles ne les remplacent pas. Aucune règle existante n'est retirée.
2. **Citations relevées par l'agent**, le 2026-12-02, sur la page *memory* (`https://code.claude.com/docs/en/memory`), lue une fois avec le navigateur intégré. La page *best-practices* n'a pas été consultée, puisque l'accès a été refusé : les trois règles s'appuient sur la page *memory* seule.
3. **`MEM002` : une section s'arrête au prochain titre de même niveau ou supérieur.** Ses sous-sections en font donc partie. Paragraphe, liste, code, citation et HTML comptent comme du contenu ; un commentaire HTML seul, un séparateur `---` ou une définition de lien n'en sont pas.
4. **`MEM002` : le message cite le texte du titre.**
5. **`MEM003` : titres reconnus en français et en anglais.**
6. **Sévérités** : `MEM001` en `warn`, `MEM002` en `warn`, `MEM003` en `error`.
7. **Dogfooding** : une section de vérification sera ajoutée au `CLAUDE.md` du dépôt.
8. **Pas de livraison règle par règle** : la phase 3 livre les trois règles ensemble, et les phases 4 et 5 restent séparées.

### Conséquence de la décision 8 : les règles ne sont pas encore actives

Enregistrer une règle dans `RULES` a trois effets immédiats, qui relèvent tous de la phase 5 :

- `test/rules-coverage.test.ts` exige alors un cas dans les tests du CLI ;
- les tests du CLI qui comptent les diagnostics cassent, et 6 snapshots changent ;
- le dogfooding échoue tant que le `CLAUDE.md` n'a pas de section de vérification.

Pour que chaque phase garde `pnpm verify` au vert, la phase 3 **écrit et teste** les règles sans les activer :

- elles sont regroupées dans une liste `MEM_RULES` de `packages/core/src/rules/index.ts`, en dehors de `RULES` ;
- leurs tests les exécutent avec `scan(input, [regle])`, qui accepte déjà une liste de règles ;
- l'activation (ajout à `RULES`), le cas CLI, les snapshots et le dogfooding sont faits en phase 5.

## Les trois règles

### `MEM001` : fichier ignoré par Claude Code, car trop gros

Puisque les règles se complètent, `MEM001` ne peut pas refaire `CMD001` (plus de 200 lignes) : chaque long fichier serait signalé deux fois. La doc donne une seconde limite, plus grave :

- **Ce qu'elle signale :** un fichier de plus de 4 Mio. Claude Code ne le charge pas du tout.
- **Source :** *memory*, section « My CLAUDE.md is too large ». Citation : « Claude Code skips a file over 4 MiB. »
- **Seuil :** `MAX_BYTES = 4 * 1024 * 1024`, issu de la doc. Il est signalé au-delà, puisque la doc dit « over ».
- **Mesure :** taille UTF-8 du contenu, calculée par une petite fonction maison. `TextEncoder` n'est pas typé dans le core, qui n'a ni types DOM ni types Node.
- **Sévérité : `warn`** (décision de l'utilisateur), comme `CMD001`.
- **Position :** ligne 1, colonne 1.
- **Message :** `File is <n> bytes: Claude Code skips files over 4 MiB (4194304 bytes) and loads none of it.`
- **Limite connue :** le CLI retire le BOM avant l'analyse, donc la taille mesurée peut être inférieure de 3 octets à celle du disque. Cet écart est négligeable et documenté.

### `MEM002` : section vide

- **Ce qu'elle signale :** un titre dont la section ne contient aucun contenu. La section va jusqu'au prochain titre de **même niveau ou supérieur**, ou jusqu'à la fin du fichier. Un sous-titre n'est pas du contenu, mais le contenu de sa sous-section compte pour la section parente.
- **Source :** *memory*, section « Write effective instructions ». Citation : « Structure: group related instructions under markdown headers and bullets. » Une section vide ne regroupe aucune instruction.
- **Blocs qui comptent comme contenu :** une constante exportée `CONTENT_BLOCKS` (choix du projet), qui contient `paragraph`, `list`, `code`, `blockquote` et `html`. Ne comptent pas : `comment` (commentaire HTML, retiré par Claude Code avant l'injection), `thematicBreak` et `definition`.
- **Exemples :**

  | Contenu | Résultat |
  |---|---|
  | `## A` / `### B` / texte | Rien : A contient B et son texte |
  | `## A` / `### B` / `## C` / texte | A et B signalés : ni l'un ni l'autre n'a de contenu |
  | `# Projet` / `## Commandes` / liste | Rien : la section de niveau 1 contient la liste |
  | Titre en dernière ligne | Signalé |
  | Titre suivi d'une citation `> # …` | Rien : la citation est du contenu |
  | Fichier sans titre | Rien |

- **Sévérité : `warn`.**
- **Position :** la ligne et la colonne du titre.
- **Message :** `Section '<texte du titre>' is empty: add instructions under it or remove the heading.` Un titre vide s'affiche `(untitled)`.
- **Invariant 7.** Si le texte du titre contient un secret reconnu par `SECRET_FORMATS` (`sec001.ts`), il est remplacé par `(redacted)`. `SEC001` signale le secret de son côté. La recherche utilise `String.prototype.search`, qui ignore l'état `lastIndex` des expressions globales.

### `MEM003` : structure minimale absente

- **Ce qu'elle signale :** aucun titre du fichier ne correspond à l'une des trois catégories attendues : commandes, architecture, vérification. Il y a un diagnostic par catégorie manquante.
- **Source :** *memory*, section « Set up a project CLAUDE.md ». Citation : « add instructions that apply to anyone working on the project: build and test commands, coding standards, architectural decisions, naming conventions, and common workflows ». La règle en retient trois catégories (choix du projet) : *build commands*, *test commands* et *architectural decisions*.
- **Catégories et mots reconnus :** une constante exportée `SECTION_KEYWORDS` (choix du projet), en français et en anglais :

  | Catégorie | Mots reconnus |
  |---|---|
  | `commands` | commands, commandes, scripts, build, development, développement |
  | `architecture` | architecture, structure, design, conception |
  | `verification` | verification, vérification, testing, tests, test, validation, checks, quality, qualité |

- **Correspondance :**
  - le texte du titre et les mots reconnus sont normalisés : minuscules (`toLowerCase`), accents retirés (`normalize("NFD")`, puis suppression des marques diacritiques), et tout caractère qui n'est ni une lettre ni un chiffre devient une espace ;
  - une catégorie est présente si l'un de ses mots apparaît comme **mot entier** dans un titre, à n'importe quel niveau ;
  - exemples : `Build & test` couvre commandes et vérification ; `Invariants et leurs garde-fous` ne couvre rien ;
  - `toLocale*` reste interdit dans le core (invariant 5).
- **Sévérité : `error`** (décision de l'utilisateur). Une fois la règle active, un CLAUDE.md sans l'une des trois sections fait échouer la CI par défaut (code `1`, sans `--fail-on warn`).
- **Position :** ligne 1, colonne 1, pour chaque catégorie manquante, dans l'ordre commandes, architecture, vérification. Le tri du rapport est stable.
- **Message :** `No section about <catégorie>: expected a heading such as <exemples>.` Par exemple : `No section about verification: expected a heading such as 'Testing' or 'Vérification'.`
- **Limites connues, assumées :**
  - la règle juge chaque fichier seul. Un projet qui répartit ses sections entre `CLAUDE.md` et `.claude/CLAUDE.md` est signalé sur chacun des deux. Juger l'ensemble demanderait de changer l'interface `Rule` ;
  - une section placée dans un fichier importé (`@docs/commands.md`) n'est pas vue, puisque le core ne lit pas les imports ;
  - la doc de `/doctor` retire du CLAUDE.md les « architecture overviews » qu'on peut retrouver dans le code. La catégorie architecture vise les *décisions* d'architecture, que cite la section « Set up a project CLAUDE.md », pas une description de l'arborescence (déjà découragée par `CMD003`).

## Extension du parsing (pour `MEM002`)

La phase 2 a reporté le contenu des sections. `MEM002` a besoin de savoir quels blocs suivent chaque titre ; la règle n'a pas l'arbre mdast. Ajout à `ParsedFile`, dans `packages/core/src/markdown.ts` :

```ts
export type BlockKind =
  | "paragraph" | "list" | "code" | "blockquote" | "html" | "comment" | "thematicBreak" | "definition";

export interface Block {
  readonly kind: BlockKind;
  /** Offset du début du bloc dans le contenu reçu. */
  readonly offset: number;
}

// Dans ParsedFile :
/** Blocs de premier niveau autres que les titres, dans l'ordre, hors frontmatter. */
readonly blocks: readonly Block[];
```

- Ce sont des faits, pas un jugement : c'est `MEM002` qui décide quels blocs comptent comme contenu.
- Les blocs viennent du même arbre et du même parcours de la racine que les titres. Le décalage du BOM et l'exclusion du frontmatter s'appliquent de la même façon.
- Sans extension du parseur, mdast ne produit à ce niveau que ces types de blocs, plus `heading`. La correspondance est exhaustive, et le typecheck le vérifie.
- Un nœud `html` qui commence par `<!--` est de type `comment`, avec le même test que `isLiteral`.

## Étapes

1. **Documentation d'abord**
   - `design-doc.md` :
     - section 3.6 : le tableau rempli (signalement, source, sévérité) et les décisions de ce plan ;
     - section 7 : la question 7 est tranchée (complément) ;
     - section 9 : une ligne de journal.
   - `tranche-verticale.md` : les points de la phase 3 marqués comme tranchés, et une note sur l'activation reportée à la phase 5.
   - `CLAUDE.md` :
     - la ligne « Travail en cours » (question 7 et citations tranchées, règles écrites mais pas encore actives) ;
     - l'étape 4 de « Ajouter une règle » (le préfixe `MEM` est désormais accepté).

2. **`packages/core/src/markdown.ts`** : `BlockKind`, `Block` et le champ `blocks` ; exports dans `index.ts`.

3. **Règles :**
   - `packages/core/src/rules/mem001.ts`, `mem002.ts` et `mem003.ts`, sur le modèle de `cmd001.ts` ;
   - constantes exportées `MAX_BYTES`, `CONTENT_BLOCKS` et `SECTION_KEYWORDS` ;
   - `packages/core/src/rules/index.ts` : `MEM_RULES = [mem001, mem002, mem003]`, **hors de `RULES`**, avec un commentaire qui renvoie à la phase 5.

4. **Contrat des règles :** dans `packages/core/test/rules.test.ts`, la regex accepte `MEM`, et les vérifications portent sur `[...RULES, ...MEM_RULES]`. Ainsi, sources et identifiants uniques sont contrôlés dès cette phase.

5. **Tests**, détaillés plus bas.

6. **`pnpm verify`.**

## Tests

Chaque règle a son fichier dans `packages/core/test/`, avec des cas sains et fautifs, CRLF compris. Les tests appellent `scan({ files, existingPaths: [] }, [regle])`.

**`mem001.test.ts`**
- 4 194 304 octets : rien ; 4 194 305 : un diagnostic `warn` en ligne 1.
- Caractères multi-octets : `"é".repeat(2_097_153)` fait 4 194 306 octets, donc signalé, alors que la chaîne n'a que 2 097 153 caractères.
- CRLF : `\r\n` compte pour 2 octets.
- Le message donne la taille exacte.
- *À mesurer :* l'analyse Markdown d'un contenu de 4 Mio. Si le test dépasse le délai par défaut de Vitest, on lui donne un délai explicite.

**`mem002.test.ts`**
- Tous les cas du tableau d'exemples ci-dessus.
- Section qui ne contient qu'un commentaire HTML, qu'un séparateur ou qu'une définition de lien : signalée.
- Section qui ne contient qu'un bloc de code ou du HTML (`<details>`) : non signalée.
- Frontmatter suivi d'un titre vide : seul le vrai titre est signalé.
- Message avec le texte du titre ; titre vide : `(untitled)`.
- Titre contenant un faux jeton, assemblé à l'exécution : `(redacted)`, et la valeur n'apparaît pas.
- CRLF : positions justes.

**`mem003.test.ts`**
- Les trois catégories présentes, en anglais, puis en français avec accents : rien.
- Aucune catégorie : trois diagnostics, dans l'ordre commandes, architecture, vérification.
- `Build & test` couvre deux catégories.
- Mot entier seulement : `Testament` ne couvre pas « test », `Restructuration` ne couvre pas « structure ».
- Majuscules et accents : `VÉRIFICATION`, `Verification`.
- Titres à n'importe quel niveau.
- Fichier sans titre : trois diagnostics.
- CRLF.
- **Le `CLAUDE.md` du dépôt**, lu par le test : seule la catégorie vérification manque. Cela documente le travail de la phase 5.

**`markdown.test.ts`** (ajouts)
- `blocks` : ordre, types, commentaire HTML distingué du HTML, frontmatter exclu, décalage du BOM.

**`rules.test.ts`** : les trois règles MEM passent le contrat (source `doc` complète, identifiant unique).

**Tests existants :** tests du CLI, snapshots et dogfooding inchangés, puisque `RULES` ne change pas.

## Fichiers touchés

- `packages/core/src/markdown.ts`, `packages/core/src/index.ts`.
- `packages/core/src/rules/mem001.ts`, `mem002.ts`, `mem003.ts` (nouveaux), `packages/core/src/rules/index.ts`.
- `packages/core/test/mem001.test.ts`, `mem002.test.ts`, `mem003.test.ts` (nouveaux), `markdown.test.ts`, `rules.test.ts`.
- `design-doc.md`, `tranche-verticale.md`, `CLAUDE.md`.
- Aucun fichier du CLI, aucune config, aucun garde-fou.

## Laissé à la phase 5

- Ajouter `MEM_RULES` à `RULES`.
- Le cas CLI exigé par `test/rules-coverage.test.ts`.
- Les tests du CLI à adapter : ceux qui comptent les diagnostics doivent filtrer par règle.
- **Les codes de sortie**, à cause de `MEM003` en `error` : toute fixture sans les trois sections rend le code `1` par défaut. Les cas de la gate 2 (« sain → `0` », « 201 lignes → `0` par défaut ») ont besoin de fixtures qui contiennent les trois sections, et la définition de la gate 2 dans le design doc doit le préciser.
- Les snapshots à mettre à jour volontairement.
- La section de vérification du `CLAUDE.md`.
- Le tableau des règles du `README.md`.

## Invariants à surveiller

- **Invariant 3 :** chaque règle a une source `doc`, avec URL, section, citation exacte et `retrievedOn: "2026-12-02"`.
- **Invariant 4 :** le seuil `MAX_BYTES` vient de la doc. `CONTENT_BLOCKS` et `SECTION_KEYWORDS` sont des choix du projet, commentés comme tels.
- **Invariant 5 :** ni `toLocale*` ni `Intl` ; `toLowerCase` et `normalize` sont autorisés.
- **Invariant 7 :** le texte d'un titre qui contient un secret n'est jamais recopié.
- **Messages en anglais**, commentaires en français.

## Vérification

```powershell
pnpm vitest run packages/core/test
```

```powershell
pnpm verify
```

Attendu : tout est vert, aucun snapshot modifié, et le scan du dépôt rend `0 problems`, puisque les règles MEM ne sont pas encore actives.
