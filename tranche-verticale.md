# Tranche verticale : les phases

> Ce document découpe la tranche verticale en phases. Il ne contient ni spec ni plan d'implémentation : chaque phase fera l'objet d'une spec à part. `design-doc.md` (révision 1) fait foi en cas de divergence.

## Périmètre

- Une tranche verticale suit le chemin complet d'une analyse : lecture des fichiers, parsing Markdown, application des règles, affichage du rapport et code de sortie.
- Point de départ : un seul fichier analysé, `CLAUDE.md` (et son emplacement alternatif `.claude/CLAUDE.md`).
- Règles visées : `MEM001` (fichier trop long), `MEM002` (section vide) et `MEM003` (structure minimale absente), décrites dans la section 3.6 du design doc.
- Le pipeline existe déjà et porte les règles `CMD001` à `CMD003` et `SEC001`. Chaque phase indique ce qui existe, ce qui reste à faire et les questions que sa spec doit trancher.

## Phase 1 : lecture des fichiers (CLI)

**Objectif.** À partir du chemin passé en paramètre, trouver les CLAUDE.md, lire leur contenu et le transmettre au core sous forme de données en mémoire.

- **Entrée :** `claudoscope scan [chemin...]`, des dossiers ou des fichiers, le répertoire courant par défaut.
- **Sortie :** une liste `{ path, content }` (chemins relatifs, séparateurs `/`), plus la liste des cibles d'import qui existent sur le disque (`existingPaths`).
- **Comportements attendus :**
  - dans un dossier, `CLAUDE.md` et `.claude/CLAUDE.md` sont lus s'ils existent, avec la casse exacte ; un fichier passé est lu quel que soit son nom ;
  - le BOM UTF-8 est retiré ;
  - dossier sans CLAUDE.md : message sur stderr, code `0` si aucun fichier n'est trouvé ;
  - chemin introuvable : code `2`, sans rapport partiel ; erreur de lecture : code `2` et message reformulé ;
  - aucune écriture sur le disque, jamais.
- **Existant :** `packages/cli/src/discover.ts` (`readClaudeFiles`, `fileExistsExactCase`) et `scanCommand` dans `packages/cli/src/main.ts`.
- **Reste à faire pour MEM :** a priori rien, les trois règles ne lisent que le contenu du CLAUDE.md.
- **À trancher dans la spec :** confirmer qu'aucune règle MEM n'a besoin d'un autre fichier (par exemple un fichier importé par `@chemin`).
- **Fin de phase :** les tests du CLI sur la découverte et la lecture passent, sous LF et CRLF.

## Phase 2 : parsing Markdown (core)

**Objectif.** Transformer le contenu brut en une représentation juste suffisante pour les règles, sans entrée/sortie.

- **Entrée :** `{ path, content }`.
- **Sortie :** un `ParsedFile`, qui expose ce que les règles consomment, et rien de plus.
- **Existant :** `packages/core/src/markdown.ts` fournit déjà le nombre de lignes physiques (`lineCount`), les zones littérales (code, code inline, commentaires HTML) et la conversion d'un offset en ligne et colonne (`positionAt`). L'arbre Markdown est construit par `mdast-util-from-markdown`, puis abandonné.
- **Reste à faire pour MEM :** conserver la liste des titres, dont `MEM002` et `MEM003` ont besoin : niveau, texte et position. Le contenu entre deux titres est reporté à la spec de `MEM002`.
- **Contraintes :**
  - core pur (invariant 1) ;
  - une seule dépendance d'exécution ;
  - CRLF traité comme LF ;
  - un `#` dans un bloc de code n'est pas un titre ;
  - parsing minimaliste : on n'expose que ce qu'une règle utilise.
- **Tranché (2026-12-02, `plan-phase-2.md`) :**
  - les titres soulignés (`===`, `---`) comptent comme les titres `#` ;
  - seuls les titres de premier niveau comptent, pas ceux d'une citation ou d'une liste ;
  - le frontmatter est ignoré ;
  - qu'est-ce qu'un « contenu », et un sous-titre seul suffit-il : reporté à la spec de `MEM002`.
- **Fin de phase :** des tests du core vérifient les titres extraits sur des contenus en mémoire, CRLF compris.

## Phase 3 : implémentation des règles (core)

**Objectif.** Écrire les trois règles MEM. Chacune lit le `ParsedFile` et produit des diagnostics `{ file, line, column, ruleId, severity, message }`.

| Règle | Signale | Appui dans le code existant |
|---|---|---|
| `MEM001` | Un fichier trop long | `lineCount` et la cible de moins de 200 lignes, déjà utilisée par `CMD001` |
| `MEM002` | Un titre sans contenu avant le titre suivant | Les titres de la phase 2 |
| `MEM003` | Une section commandes, architecture ou vérification absente | Les titres de la phase 2 |

- **Contraintes :**
  - chaque règle cite la doc officielle (URL, section, citation, date de relevé), sinon elle n'existe pas (invariant 3) ;
  - un seuil qui ne vient pas de la doc est une constante marquée « choix du projet » (invariant 4) ;
  - un identifiant n'est jamais réutilisé (invariant 6) ;
  - chaque règle a un cas sain et un cas fautif, CRLF compris.
- **Tranché (2026-12-02, `plan-phase-3.md`) :**
  - les règles MEM complètent les règles `CMD` et `SEC` ; `MEM001` signale donc la limite de 4 Mio plutôt que de refaire `CMD001` ;
  - les trois citations viennent de la page *memory* ;
  - sévérités : `MEM001` warn, `MEM002` warn, `MEM003` error ;
  - `MEM003` reconnaît des mots entiers en français et en anglais, avec un diagnostic par catégorie manquante.
- **Activation :** écrites en phase 3 dans `MEM_RULES`, hors de `RULES`, les règles sont finalement activées en phase 4, pour prouver leur affichage par le vrai CLI.
- **Fin de phase :** chaque règle a ses tests unitaires dans le core (`packages/core/test/<id>.test.ts`), et le contrat des règles accepte le préfixe `MEM`.

## Phase 4 : affichage côté CLI

**Objectif.** Rendre les diagnostics en texte ou en JSON, et fixer le code de sortie.

- **Existant :**
  - `formatText` et `formatJson` dans `packages/core/src/report.ts` ;
  - le JSON porte `schemaVersion: 1` ;
  - `--format text|json`, `--fail-on error|warn` ;
  - codes de sortie `0` (rien n'atteint le seuil), `1` (au moins un diagnostic l'atteint), `2` (erreur d'usage ou d'exécution) ;
  - sortie triée et identique d'une exécution à l'autre.
- **Reste à faire pour MEM :**
  - vérifier que les messages des diagnostics MEM sont en anglais, nomment le problème et restent lisibles dans les deux formats ;
  - ajouter des règles ne change pas la forme du JSON, donc `schemaVersion` reste à `1`.
- **Tranché (2026-12-02, `plan-phase-4.md`) :**
  - les règles MEM sont activées dès cette phase ; les fixtures des tests du CLI reçoivent en fin de fichier les trois sections attendues par `MEM003`, et les snapshots existants ne changent pas ;
  - le texte cité est nettoyé dans les règles, par `printable` (sauts de ligne, caractères de contrôle, contrôles bidirectionnels) ;
  - les exemples accentués des messages de `MEM003` sont gardés ;
  - `MEM001` et `MEM003` signalent en 1:1, `MEM002` à la position du titre ;
  - un cas de bout en bout par règle MEM, et une section de vérification dans le `CLAUDE.md` du dépôt.
- **Fin de phase :** `claudoscope scan` affiche les diagnostics MEM en texte et en JSON, avec le bon code de sortie selon `--fail-on`.

## Phase 5 : fixtures, snapshots et dogfooding

**Objectif.** Prouver le comportement de bout en bout et le figer, puis appliquer les règles au dépôt lui-même.

- **Fixtures :**
  - des mini-dépôts générés dans le dossier temporaire par `createRepo` (`packages/cli/test/helpers.ts`), jamais un CLAUDE.md versionné dans un sous-dossier ;
  - au moins une fixture saine et une fixture fautive par règle, CRLF compris.
- **Snapshots :**
  - un snapshot ne se met à jour (`pnpm vitest run -u`) que si le changement de sortie est voulu.
- **Déjà fait en phase 4 :** un cas de bout en bout par règle MEM, avec snapshots texte et JSON (exigé par `test/rules-coverage.test.ts`) ; la section de vérification du `CLAUDE.md` du dépôt, qui passe toutes les règles sous `--fail-on warn` ; le tableau des règles du `README.md`.
- **Tranché (2026-12-02, `plan-phase-5.md`) :**
  - un cas sain de bout en bout par règle MEM, en plus du cas « healthy repository » ;
  - CRLF de bout en bout pour les trois règles, et des cas limites (secret dans un titre, frontmatter, titres ignorés, contrôle bidirectionnel dans un import) ;
  - les limites assumées sont figées par des tests : BOM pour `MEM001`, sections réparties et fichier qui ne fait qu'importer pour `MEM003` ;
  - le vocabulaire de `MEM003` ne change pas, et `scan.test.ts` n'est pas découpé ;
  - `pnpm verify` refuse d'écrire un snapshot (`--update=none`) ; on ajoute un snapshot avec `pnpm vitest run --update=new`, puis on le relit ;
  - les gates 2 et 4 du design doc nomment les règles MEM.
- **Fin de phase :** `pnpm verify` passe, avec zéro diagnostic sur le dépôt lui-même.

## Bilan de la tranche

Les cinq phases sont livrées. `claudoscope scan` lit les CLAUDE.md, les analyse, applique les règles `CMD`, `SEC` et `MEM`, et affiche un rapport texte ou JSON déterministe. Chaque règle MEM est prouvée de bout en bout sur des fixtures saines et fautives, CRLF compris, et le dépôt passe ses propres règles sous `--fail-on warn`.

Restent hors de la tranche :

- les limites assumées de `MEM003` : chaque fichier est jugé seul, et les imports ne sont pas suivis. Les lever demande de changer l'interface `Rule` ;
- la preuve sous Linux, qui attend une CI (question 6 du design doc).

## Remarque sur l'ordre

Les phases 1 et 4 fonctionnent déjà. Une règle devient donc visible de bout en bout dès qu'elle est écrite en phase 3. Pour garder `pnpm verify` au vert à chaque commit, les phases 2, 3 et 5 peuvent être livrées règle par règle : `MEM001` d'abord (sans changer le parsing), puis les titres avec `MEM002`, puis `MEM003`.

## Décisions à prendre avant les specs

1. Remplacement ou complément des règles `CMD` et `SEC` (question 7).
2. Citations de la doc pour `MEM002` et `MEM003`.
3. Sévérité de chaque règle MEM.
4. Titres reconnus et langue pour `MEM003`.
