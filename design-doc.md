# claudoscope : Design Doc (révision 1)

> Révision 1 du 2026-12-01. Elle **fait foi** et remplace la version d'origine, qui reste consultable dans l'historique git. Les changements sont listés en section 9.
>
> Documentation de référence consultée le 2026-11-28 : `code.claude.com/docs/en/memory` et `code.claude.com/docs/en/best-practices`. Les citations des règles ont été relevées le 2026-11-30 (champ `retrievedOn` de chaque règle).

## 1. Contexte

- Le comportement d'un agent Claude Code dans un dépôt est encadré par `CLAUDE.md`, `.claude/rules/`, `.claude/settings.json` et `.mcp.json`. Ces fichiers dérivent facilement : ils deviennent trop longs, fragiles, trop larges ou dangereux.
- Claude Code charge CLAUDE.md comme **contexte**, pas comme configuration imposée (doc *memory*, section « CLAUDE.md vs auto memory »). Un défaut y dégrade donc l'agent sans produire d'erreur visible.
- claudoscope est un **linter déterministe** pour ces fichiers, sur le modèle d'ESLint : des règles codées, un rapport et un code de sortie.
- Décisions structurantes :
  - moteur déterministe ;
  - CLI locale d'abord ;
  - usage interne avant une publication open source ;
  - TypeScript sur Node.js ;
  - v1 limitée à `CLAUDE.md` ;
  - règles adossées à la documentation officielle d'Anthropic.

## 2. Objectifs / Non-objectifs

### Objectifs

- Un linter déterministe et reproductible : même entrée, même sortie, sans réseau ni clé d'API.
- Une CLI utilisable en local **et comme gate de CI dès la v1**, avec un code de sortie qui dépend d'un seuil de sévérité.
- Une v1 limitée aux CLAUDE.md du projet. Le pipeline `découverte → analyse → règles → rapport` est générique dès le premier commit, pour accueillir les autres fichiers ensuite.
- Chaque règle est adossée à un passage de la doc officielle. La seule exception concerne les règles de sécurité (invariant 3).
- Une publication open source sous licence MIT, après l'usage interne.

### Non-objectifs v1

- Pas de jugement par LLM ni de moteur hybride.
- Pas d'auto-fix : l'outil reste en lecture seule.
- Pas de fichier de configuration utilisateur : toutes les règles sont actives avec leur sévérité par défaut.
- Pas d'analyse de `.claude/settings.json`, `.mcp.json` ni `.claude/rules/`. La v1 traite donc le « trop long » et le « fragile », et pas encore le « trop large » (permissions, serveurs MCP).
- Ni `CLAUDE.local.md`, ni CLAUDE.md dans les sous-dossiers, ni `~/.claude`, ni `AGENTS.md`. L'ordre d'extension sera défini plus tard.
- Pas d'imports absolus ni `@~/…` ; ils seront traités dans une phase ultérieure. Pas de suivi récursif des imports.
- Pas de GitHub Action ni de plugin Claude Code comme première surface.

## 3. Design

### 3.1 Surface produit

- Une seule commande : `claudoscope scan [chemin...]`. Sans chemin, elle analyse le répertoire courant. Chaque chemin est un dossier ou un fichier, et plusieurs chemins sont acceptés (révisé le 2026-12-02).
- Fichiers analysés : dans chaque dossier passé, `CLAUDE.md` **et** `.claude/CLAUDE.md`, s'ils existent. *La doc dit seulement que le fichier projet peut se trouver à l'un ou l'autre endroit, sans indiquer de priorité. Analyser les deux évite d'ignorer un fichier que Claude Code charge peut-être.*
- Un fichier passé explicitement est analysé quel que soit son nom (choix du projet, sur le modèle d'ESLint). Un fichier atteint deux fois, par exemple par `scan . CLAUDE.md`, n'est analysé qu'une fois.
- Tous les chemins sont validés avant toute lecture : un chemin introuvable donne le code `2`, sans rapport partiel.
- Un dossier sans CLAUDE.md produit un message sur stderr ; le code dépend des autres chemins et vaut `0` si aucun fichier n'est trouvé. *Un dépôt sans CLAUDE.md n'est pas une configuration défectueuse.*
- Les chemins du rapport sont relatifs au répertoire de travail, avec des `/`. *Avec plusieurs dossiers, des chemins relatifs à chacun d'eux seraient ambigus.*
- Une erreur de lecture donne le code `2` et un message reformulé, `cannot read <chemin>: <raison>`, jamais le message brut de Node, qui dépend de la plateforme.
- La sortie terminal indique, pour chaque diagnostic : `fichier:ligne:colonne`, la règle, la sévérité et le message. Elle est triée par fichier, puis ligne, puis règle.
- Options :
  - `--format text|json` (`text` par défaut). Le JSON porte un champ `schemaVersion`.
  - `--fail-on error|warn` (`error` par défaut).
  - `-h, --help` affiche l'aide (code `0`).
  - `-v, --version` affiche la version du paquet (code `0`). Un manifeste illisible donne le code `2` (erreur d'exécution), et non un rejet non géré.
- Codes de sortie :

| Code | Signification |
|---|---|
| `0` | Aucun diagnostic n'atteint le seuil |
| `1` | Au moins un diagnostic atteint le seuil |
| `2` | Erreur d'usage ou erreur d'exécution |

*Justification :* `--fail-on` laisse la CI choisir sa tolérance, sans code de sortie supplémentaire à connaître.

- Aucune option ne baisse la sévérité d'une règle (pas de configuration en v1). Depuis l'activation des règles MEM (2026-12-02), `MEM003` est en `error` : un CLAUDE.md sans section de commandes, d'architecture ou de vérification rend le code `1` par défaut, sans `--fail-on warn`. C'est voulu.
- Un message de diagnostic tient sur une ligne et ne contient aucun caractère de contrôle brut : le texte qu'une règle recopie du fichier passe par `printable` (voir 3.6).

### 3.2 Stack

| Choix | Décision | Justification |
|---|---|---|
| Langage | TypeScript strict | Des types exacts sur le modèle évitent les règles qui se trompent sans bruit. |
| Runtime | Node.js ≥ 24 (champ `engines`) pour les utilisateurs ; Node 24 imposé au développement par `devEngines.runtime` (pnpm le télécharge, version figée dans le lockfile) | Node 20 n'est plus maintenu depuis avril 2026 ; la v24 est une LTS maintenue jusqu'en avril 2028. Développer sur le plancher garantit que la gate 0 est prouvée là où elle est promise. |
| Modules | ESM | C'est le standard de Node, sans double build. |
| Gestionnaire de paquets | pnpm | Rapide et strict sur les dépendances fantômes. |
| Parsing Markdown | `mdast-util-from-markdown`, seule dépendance à l'exécution | Sans arbre de syntaxe, un `# commentaire` ou un `@chemin` dans un bloc de code serait pris pour un titre ou un import. La doc précise que les imports sont ignorés dans le code. |
| Arguments de la CLI | `node:util parseArgs` | Une sous-commande et deux options ne justifient pas une dépendance. |
| Lint du code source | ESLint en configuration plate (`eslint.config.js`) avec `typescript-eslint`, en dépendance de développement seulement | ESLint garde le code de claudoscope cohérent et fait respecter l'invariant 1 dès l'éditeur, via `no-restricted-imports` et `no-restricted-globals` sur `packages/core`. |
| Organisation | Workspace pnpm à deux paquets : `packages/core` et `packages/cli` | Voir 3.3 : la frontière est portée par le graphe de dépendances. |
| Tests | Vitest, fixtures de mini-dépôts et snapshots | Snapshots mûrs, en dépendance de développement seulement. |
| Build | `tsc` seul | Rien à empaqueter pour un paquet Node pur. |

> ESLint sert ici à vérifier **le code de claudoscope**. Ce n'est pas le moteur d'analyse des CLAUDE.md : l'option « plugin ESLint comme moteur » reste écartée (section 4).

### 3.3 Architecture en frontières

Un workspace pnpm à deux paquets. La frontière est vérifiée à trois niveaux (invariant 1) : le graphe de dépendances (`core` ne dépend d'aucun autre paquet du workspace, et sa seule dépendance externe est `mdast-util-from-markdown`), ESLint, et TypeScript (`core` est compilé avec `"types": []`, donc sans les types Node).

```
packages/cli/   ──>  packages/core/
 claudoscope          @claudoscope/core (API interne)
 (fs, process)        (pur : parse → rules → report)
```

| Paquet | Responsabilité | Interdits |
|---|---|---|
| `packages/core` (`@claudoscope/core`, publié avec le CLI) | Reçoit un `ScanInput` en mémoire et retourne des `Finding[]`, puis le rendu texte ou JSON. | Aucun `fs`, `process`, réseau ni horloge. Une seule dépendance : `mdast-util-from-markdown`. |
| `packages/cli` (`claudoscope`, porte le `bin`) | Découvre les fichiers, les lit, teste si les cibles d'import existent, appelle le core, écrit la sortie, fixe le code. | Aucune écriture dans le dépôt analysé. |

- **Le contrat d'entrée du core** : `ScanInput = { files: { path, content }[], existingPaths: string[] }`.
  - Le CLI vérifie lui-même que les cibles d'import relatives existent et transmet le résultat dans `existingPaths`.
  - Le core n'a donc jamais besoin du disque.
- **Le modèle de règle** : `{ id, severity, docs (une ligne), source: { url, section, citation, relevé } | { sécurité: justification }, check(ctx) → Finding[] }`.
- **Les surfaces futures** (Action CI, plugin Claude Code, LSP) consomment `@claudoscope/core`. Le core ne dépend jamais d'une surface.
- **Publication du core** (révisé le 2026-12-01) : il est publié avec le CLI, en versions alignées, comme API interne sans garantie semver. Un CLI compilé par `tsc` seul ne peut pas embarquer un paquet non publié : un core privé rendrait `npx claudoscope` impossible (gate 6). `test/packages.test.ts` vérifie l'alignement des versions et la dépendance unique du core.

### 3.4 Première tranche verticale

Elle contient deux règles qui traversent toutes les frontières :

| ID | Ce qu'elle signale | Source | Sévérité |
|---|---|---|---|
| `CMD001` | Un CLAUDE.md de plus de 200 lignes | *memory*, section « Write effective instructions » : la doc fixe une cible de moins de 200 lignes | warn |
| `CMD002` | Un import relatif `@chemin` dont la cible n'existe pas, en dehors du code inline et des blocs de code | *memory*, section « Import additional files » : résolution depuis le fichier importateur, imports ignorés dans le code | error |

*Pourquoi ces deux-là :* CMD001 a un seuil chiffré par la doc elle-même. CMD002 met à l'épreuve l'arbre de syntaxe, la résolution de chemins et le contrat CLI → core.

La tranche livre aussi les deux formats de rapport, `--fail-on` et les codes de sortie.

**Décisions d'implémentation (2026-11-30)** :

- *CMD001* compte les lignes physiques du fichier, commentaires HTML compris (question 1 tranchée). Un saut de ligne final n'ouvre pas de ligne. Le diagnostic est placé sur la ligne 201. La doc vise « under 200 lines » ; le seuil retenu signale à partir de 201 lignes, comme décidé plus haut.
- *CMD002* reconnaît un `@` en début de ligne ou après une espace ; le chemin s'arrête à la première espace non échappée (`\ ` fait partie du chemin). Il ignore les blocs de code, le code inline, les chemins entre guillemets, les imports absolus et `@~/`. Choix du projet : il ignore aussi les commentaires HTML, puisque la doc les retire avant l'injection.
- *CMD002, réduction du bruit* (révision 1, choix du projet) : un jeton relatif n'est traité comme un import que s'il **ressemble à un fichier**, c'est-à-dire s'il commence par `./` ou `../`, ou si son dernier segment porte une extension qui commence par une lettre (`FILE_EXTENSION`). Les paquets scopés (`@types/node`), les mentions (`@team`), les décorateurs (`@Injectable`) et les versions (`@scope/pkg@1.2.3`) écrits en prose sont écartés : Claude Code les ignore sans bruit, et les signaler en `error` ferait échouer la CI sur un CLAUDE.md sain. Contrepartie assumée : un import sans extension ni `./` (`@Makefile`) n'est pas vérifié.
- *CMD002, ponctuation finale* : selon la doc, elle fait partie du chemin, donc `@README.md.` vise bien `README.md.` et reste signalé. La ponctuation (`TRAILING_PUNCTUATION`) n'est retirée que pour juger si le jeton ressemble à un fichier, et le message l'indique : « the trailing '.' is part of the path ».
- Le CLI vérifie l'existence des cibles **avec la casse exacte** de chaque segment, pour que le résultat soit le même sous Windows et sous Linux (invariant 5).
- Le core expose `collectImportTargets(files)` : le CLI connaît ainsi les chemins à tester sans parser le Markdown lui-même.
- Sans CLAUDE.md, le rapport (vide) est quand même écrit sur stdout, pour qu'une CI qui lit le JSON reçoive un document valide.
- Les fixtures sont des mini-dépôts générés dans le dossier temporaire : un CLAUDE.md versionné dans un sous-dossier serait chargé par Claude Code comme contexte.

### 3.5 Jeu de règles v1, après la tranche

| ID | Ce qu'elle signale | Source | Sévérité |
|---|---|---|---|
| `CMD003` | Une arborescence de fichiers recopiée : un bloc de lignes avec des caractères d'arbre (`├──`, `└──`) | *best-practices*, section « Keep CLAUDE.md short » : n'écrire que ce que Claude ne peut pas trouver en lisant le dépôt | warn |
| `SEC001` | Un secret en clair, reconnu par une liste fixe de formats de jetons connus | Règle de sécurité : la doc ne traite pas les secrets, mais un CLAUDE.md est versionné et partagé | error |

- Pour `SEC001`, le rapport donne la position et le format reconnu, **jamais la valeur**.
- Les seuils qui ne viennent pas de la doc (par exemple le nombre minimal de lignes d'arbre pour CMD003) sont des constantes marquées « choix du projet ».

**Décisions d'implémentation (2026-11-30)** :

- *CMD003* cite la section « Keep CLAUDE.md short » : « only holds what Claude couldn't work out from the code itself ». Un bloc est une suite de lignes contenant `├──`/`└──` ou commençant par `│`. Le bloc est signalé à partir de **3 branches** (`MIN_TREE_BRANCHES`, choix du projet), sur sa première ligne. Les blocs de code sont analysés, puisque c'est là qu'on recopie le plus souvent un arbre.
- *SEC001* reconnaît une liste fixe de préfixes distinctifs : clés Anthropic, OpenAI, Google et AWS, jetons GitHub (classiques et fine-grained), GitLab, Slack et npm, clés Stripe live, et en-têtes de clé privée. Les blocs de code sont analysés. Le message nomme le format, jamais la valeur. Les fixtures de test assemblent les faux secrets à l'exécution, pour qu'aucune valeur au format d'un vrai jeton ne soit versionnée.
- *Test d'architecture* (`test/architecture.test.ts`) : il lit les imports (statiques, réexports, `import()`) et les identifiants du code de chaque `packages/*/src` avec l'API de TypeScript. Il refuse un module Node intégré ou une surface dans le core, `child_process` partout, et toute API d'écriture disque (`writeFile`, `mkdir`, `rm`, `open`, `writeSync`…) partout. Révision 1 : il refuse aussi dans le core les identifiants qui lisent l'environnement, l'horloge, l'aléatoire ou la locale (`process`, `Date`, `random`, `Intl`, `localeCompare`…).
- *Barrières de la gate 3* (révision 1, `test/barriers.test.ts`) : une sonde `import … from "node:fs"`, en mémoire, est soumise aux trois barrières. ESLint (API `ESLint.lintText`) et le typecheck (API TypeScript, avec la configuration du core) doivent la rejeter dans le core et l'accepter dans le CLI ; le test d'architecture doit la rejeter. La gate 3 est ainsi prouvée par `pnpm test`, sans processus enfant.
- *Parité ESLint et test* (révision 1) : ESLint interdit au core **tous** les modules Node intégrés (`builtinModules`), comme le test d'architecture, ainsi que `Math.random`, `crypto`, `Intl` et les méthodes `toLocale*` / `localeCompare` (invariant 5).
- *Méta-tests* (révision 1) : `test/rules-coverage.test.ts` vérifie que chaque règle a son fichier `packages/core/test/<id>.test.ts` et un cas dans les tests du CLI (invariant 6) ; `packages/core/test/report.test.ts` fige la forme du JSON de `schemaVersion` 1 (invariant 8).

### 3.6 Jeu de règles MEM

Décision du 2026-12-01 : un jeu de trois règles préfixées `MEM`. Décision du 2026-12-02 (question 7) : elles **complètent** les règles `CMD` et `SEC`, qui restent actives. Les citations ont été relevées le 2026-12-02 sur la page *memory* (`code.claude.com/docs/en/memory`).

| ID | Ce qu'elle signale | Source | Sévérité |
|---|---|---|---|
| `MEM001` | Un fichier de plus de 4 Mio, que Claude Code ne charge pas du tout | *memory*, section « My CLAUDE.md is too large » : « Claude Code skips a file over 4 MiB. » | warn |
| `MEM002` | Une section vide : un titre sans contenu jusqu'au prochain titre de même niveau ou supérieur | *memory*, section « Write effective instructions » : « Structure: group related instructions under markdown headers and bullets. » | warn |
| `MEM003` | Une structure minimale absente : aucune section sur les commandes, l'architecture ou la vérification | *memory*, section « Set up a project CLAUDE.md » : « build and test commands, coding standards, architectural decisions, naming conventions, and common workflows » | error |

**Décisions d'implémentation (2026-12-02, phase 3 de `tranche-verticale.md`)** :

- *Activation* : les trois règles, écrites et testées en phase 3 hors de `RULES`, sont actives depuis la phase 4 (révisé le 2026-12-02). Les fixtures saines des tests du CLI contiennent les trois sections attendues par `MEM003`, ajoutées en fin de fichier pour que les positions des autres diagnostics ne bougent pas.
- *MEM001* ne refait pas `CMD001` (plus de 200 lignes), sans quoi chaque long fichier serait signalé deux fois. Elle signale la seconde limite de la doc : au-delà de 4 Mio (`MAX_BYTES`, issu de la doc), le fichier est ignoré. La taille est celle du contenu en UTF-8, BOM retiré par le CLI.
- *MEM002* : une section va jusqu'au prochain titre de même niveau ou supérieur, ses sous-sections comprises. Comptent comme contenu les blocs `paragraph`, `list`, `code`, `blockquote` et `html` (`CONTENT_BLOCKS`, choix du projet) ; un commentaire HTML seul, un séparateur ou une définition de lien n'en sont pas. Le message cite le texte du titre, sauf s'il contient un secret reconnu par `SEC001` : il est alors remplacé par `(redacted)` (invariant 7). Pour cette règle, `ParsedFile` expose les blocs de premier niveau (`blocks` : type et offset), hors titres et hors frontmatter.
- *MEM003* : trois catégories, commandes, architecture et vérification, reconnues par mots entiers dans les titres de tout niveau, en français et en anglais (`SECTION_KEYWORDS`, choix du projet). La comparaison ignore la casse et les accents (`toLowerCase`, `normalize("NFD")`), jamais `toLocale*`. Un diagnostic par catégorie manquante, en ligne 1. Limites assumées : chaque fichier est jugé seul, et une section placée dans un fichier importé n'est pas vue. Ces deux limites sont figées par des tests du CLI (phase 5), comme celle du BOM pour *MEM001* : un fichier dont seul le BOM fait dépasser 4 Mio sur le disque n'est pas signalé.
- *Architecture* : la catégorie vise les décisions d'architecture citées par la doc, pas une description de l'arborescence, que `/doctor` retire et que `CMD003` décourage déjà.

**Décisions d'affichage (2026-12-02, phase 4 de `tranche-verticale.md`)** :

- *Texte cité nettoyé dans les règles*, pas dans le formateur : `printable` (`packages/core/src/printable.ts`) remplace chaque suite de sauts de ligne et de tabulations par une espace, les autres caractères de contrôle (C0, DEL, C1) par `\xHH`, et les contrôles bidirectionnels par `\uHHHH`. Il s'applique au titre cité par `MEM002` (après la recherche de secret, faite sur le texte brut) et au jeton et à la cible cités par `CMD002`. *Sans lui, un titre setext sur deux lignes cassait le format texte, et un caractère d'échappement recopié pilotait le terminal.*
- *Positions* : `MEM001` et `MEM003`, qui jugent le fichier entier, signalent en 1:1.
- *Messages* : les exemples de `MEM003` restent accentués (`'Vérification'`) ; la sortie est en UTF-8.
- *Format* : `SCHEMA_VERSION` reste à `1`, puisque la forme du JSON ne change pas.

**Décisions de parsing (2026-12-02, phase 2 de `tranche-verticale.md`)** :

- `ParsedFile` expose les titres (`headings` : niveau, texte brut, position), avec des types propres au core, jamais les types mdast. Les titres soulignés (`===`, `---`) comptent comme les titres `#`.
- Seuls les titres de premier niveau du document comptent : un titre dans une citation ou un élément de liste n'est pas un titre de section (choix du projet).
- Le frontmatter est ignoré (choix du projet) : une première ligne `---` fermée par une autre ligne `---`. Ses lignes ne produisent aucun titre ; les zones littérales et les imports n'en tiennent pas compte.
- Le texte d'un titre est livré brut, sans normalisation : elle appartient à `MEM003`.
- Ce qu'il y a entre deux titres, et le cas d'une section qui ne contient qu'un sous-titre, sont reportés à la spec de `MEM002`.
- Un BOM en tête du contenu ne décale plus les offsets : le parseur le retire, `parseFile` corrige ses offsets d'autant.

## 4. Alternatives écartées

| Alternative | Raison du rejet (trade-off) |
|---|---|
| Moteur LLM ou hybride | Il est plus puissant sur le sens, mais on perd le déterminisme, chaque exécution coûte, une clé API devient obligatoire et les snapshots ne sont plus stables. |
| Plugin ESLint comme moteur d'analyse des CLAUDE.md | On gagnerait son écosystème, mais il analyse un fichier à la fois et il est lourd à installer pour l'utilisateur. ESLint est retenu uniquement pour le code de claudoscope. |
| Biome à la place d'ESLint (lint du code) | Il est plus rapide et réunit lint et formatage, mais il ne restreint pas les imports par dossier aussi finement, ce qui fait perdre la vérification de l'invariant 1 dans l'éditeur. |
| Go ou Rust, binaire unique | Le démarrage serait instantané, mais la cible a déjà Node.js et le développement serait plus lent. |
| Bun / Deno | Ils sont plus rapides (Bun) ou ont des permissions natives (Deno), mais la compatibilité Node et npm serait moins bonne. La lecture seule est garantie autrement, par un test. |
| Node 20 | Il est plus largement installé, mais il n'est plus maintenu depuis avril 2026. |
| Markdown en texte brut (lignes et `#`) | Aucune dépendance, mais il y aurait des faux positifs sur les `#` et les `@` placés dans des blocs de code. |
| remark ou remark-lint complet | Ses règles existent déjà, mais il apporte beaucoup de dépendances pour un besoin couvert par `mdast-util-from-markdown`. |
| oclif / `commander` | Ils sont plus confortables, mais surdimensionnés pour une seule commande ; `parseArgs` suffit. |
| tsup | Il empaquette clé en main, mais c'est une dépendance de plus alors que `tsc` suffit. |
| Core privé, embarqué dans le CLI par un bundler | Le core resterait hors du registre, mais il faudrait une dépendance de build de plus, alors que tsup est déjà écarté. Décision du 2026-12-01. |
| `bundledDependencies` pour embarquer le core | Pas de bundler, mais le mécanisme est fragile avec les liens symboliques du workspace pnpm, et le core devrait alors porter lui-même `mdast-util-from-markdown` dans l'archive. |
| Paquet unique avec `src/core` et `src/cli` | Plus simple à outiller, mais la frontière ne reposerait que sur ESLint et un test. Avec deux paquets, `core` n'a ni dépendance ni types Node : la frontière est structurelle. Décision révisée le 2026-11-30. |
| Code de sortie `3` pour les avertissements | Il distingue les avertissements, mais une CI échouerait par défaut ; `--fail-on` résout mieux ce besoin. |
| Ne lire que le premier CLAUDE.md trouvé | C'est plus simple, mais la doc ne fixe aucune priorité, donc on risque d'ignorer un fichier que Claude Code charge. |
| Règle « section démesurée » | Elle serait utile, mais la doc ne donne aucun appui, ce que l'invariant 3 interdit. |
| Action GitHub ou plugin Claude Code comme première surface | La distribution serait séduisante, mais on se couplerait à un écosystème avant d'avoir prouvé la valeur des règles. |
| Validation complète du schéma JSON | La couverture serait large, mais aucun schéma officiel ne peut être cité. |

## 5. Invariants d'architecture (pour le futur CLAUDE.md)

1. `packages/core` ne fait aucune entrée/sortie : ni `fs`, ni `process`, ni réseau, ni horloge. ESLint (`no-restricted-imports`, `no-restricted-globals`), sa configuration TypeScript (`"types": []`) et un test d'architecture le vérifient.
2. L'outil ne modifie jamais les fichiers analysés : aucune écriture, aucun `child_process`.
3. Chaque règle cite la doc officielle (URL, section, citation, date de relevé). Seule exception : une règle de sécurité, avec une justification écrite. Sans l'un ou l'autre, la règle n'existe pas.
4. Un seuil vient de la doc ; sinon, il est marqué « choix du projet ».
5. Déterminisme : sortie triée, chemins normalisés avec `/`, aucune dépendance à l'environnement. Les snapshots le garantissent.
6. Une règle a un identifiant stable (jamais réutilisé), une sévérité, une ligne de documentation, et des tests sur une fixture saine et une fixture fautive avant d'être fusionnée.
7. Le rapport ne recopie jamais la valeur d'un secret.
8. Tout changement incompatible du JSON incrémente `schemaVersion`.
9. Les surfaces dépendent du core ; le core ne dépend d'aucune surface. Toute dépendance à l'exécution ajoutée est justifiée par écrit.
10. Le code fusionné passe ESLint sans erreur et sans désactivation de règle non justifiée.

## 6. Gates de validation

| # | Phase | Preuve observable |
|---|---|---|
| 0 | Création du dépôt | Sur un clone propre, sous Node 24 : `pnpm install`, le lint ESLint, le build et les tests passent. Node 24 est imposé par `devEngines` ; `pnpm install --frozen-lockfile` puis `pnpm verify` en donnent la preuve (procédure dans le README). |
| 1 | Core minimal | Un test Vitest exécute `CMD001` sur un contenu en mémoire et produit le finding attendu. |
| 2 | Tranche verticale | Sur les fixtures, `claudoscope scan` donne : sain → `0` ; CLAUDE.md de 201 lignes → `CMD001`, avec `0` par défaut et `1` sous `--fail-on warn` ; import cassé → `CMD002` et `1` ; import cassé dans un bloc de code → rien ; `./CLAUDE.md` et `./.claude/CLAUDE.md` présents → les deux sont analysés. Les fixtures qui ne testent pas `MEM003` contiennent les trois sections qu'elle attend. Chaque règle MEM a une fixture saine et une fixture fautive de bout en bout, et un cas CRLF qui passe par la lecture disque. Les snapshots texte et JSON sont stables : `pnpm verify` lance Vitest avec `--update=none`, si bien qu'un snapshot absent fait échouer la vérification au lieu d'être écrit sans relecture ; `test/packages.test.ts` vérifie que l'option reste dans le script. |
| 3 | Invariants | Un import de `fs` ajouté dans `packages/core` fait échouer ESLint, le typecheck et le test d'architecture (`test/barriers.test.ts` le prouve à chaque `pnpm test`). Le test échoue aussi si un paquet importe `child_process`. Un test échoue si une règle n'a pas de source, pas de fichier de tests ou pas de cas CLI. Deux exécutions donnent une sortie identique à l'octet près. |
| 4 | Jeu de règles v1 | `CMD003`, `SEC001` et `MEM001` à `MEM003` passent sur leurs fixtures. Le snapshot de `SEC001` ne contient pas la valeur du secret, ni celui de `MEM002` quand le secret est dans un titre (`(redacted)`). Les limites assumées de `MEM001` (BOM) et de `MEM003` (sections réparties, fichier qui ne fait qu'importer) sont figées par des tests. |
| 5 | Dogfooding | claudoscope analyse son propre dépôt, même sous `--fail-on warn`. Depuis le 2026-12-02, le dépôt a de nouveau un CLAUDE.md : le scan l'analyse et rend le code `0`, sans diagnostic ni message sur stderr. `test/dogfood.test.ts` le rejoue à chaque `pnpm test`, et `pnpm verify` sur le binaire compilé. |
| 6 | Publication (hors v1) | Les archives de `pnpm -r pack`, installées dans un dépôt tiers vierge, font fonctionner `npx claudoscope scan`. La preuve est manuelle (procédure dans le README) : `pnpm verify` ne la rejoue pas, parce qu'elle demande le réseau et des processus enfants. Elle sera automatisée avec la CI. |

## 7. Questions ouvertes

1. ~~Comment compter les lignes pour `CMD001` ?~~ Tranché le 2026-11-30 : lignes physiques, commentaires HTML compris (voir 3.4).
2. ~~Windows est-il une cible obligatoire ?~~ Tranché le 2026-12-01 : Windows et Linux sont des cibles. Les gates 2 et 3 doivent passer sur les deux, CRLF compris. Le développement se fait sous Windows, où elles sont prouvées (tests CRLF, casse exacte des chemins) ; la preuve sous Linux est reportée à l'ajout d'une CI.
3. ~~En quelle langue sont les messages du rapport ?~~ Tranché le 2026-12-01 : en anglais, pour les diagnostics, l'aide et les erreurs d'usage ; les snapshots sont figés ainsi. Les commentaires du code et les messages ESLint internes restent en français.
4. Qui revérifie les citations quand la doc change, et à quel moment ?
5. Reporté : l'ordre d'extension après la v1 (`.claude/rules`, `settings.json`, `.mcp.json`, `CLAUDE.local.md`, sous-dossiers) et le suivi récursif des imports.
6. En attente : une CI (matrice Ubuntu et Windows sous Node 24, avec le pack de la gate 6). D'ici là, les gates sont prouvées en local par `pnpm verify` et les procédures du README.
7. ~~Les règles `MEM001` à `MEM003` remplacent-elles les règles `CMD` et `SEC` ? Quel passage de la doc appuie `MEM002` et `MEM003` ?~~ Tranché le 2026-12-02 : elles les complètent, et les trois citations viennent de la page *memory* (voir 3.6).

## 8. Verdict final

**Prêt pour création du dépôt : oui.**
Le nom, la licence, le runtime, le gestionnaire de paquets, l'outillage (lint, tests, build) et la structure sont tranchés.

**Révision 1 :** les gates 0 à 5 sont prouvées en local sous Windows, et la gate 6 par une procédure manuelle. Depuis le 2026-12-02, la gate 5 applique de nouveau toutes les règles au CLAUDE.md du dépôt, et la tranche verticale des règles MEM (`tranche-verticale.md`) est livrée : lecture, parsing, règles, affichage, fixtures et dogfooding. Restent ouvertes la preuve sous Linux et l'automatisation de la gate 6, toutes deux liées à la CI (question 6).

## 9. Journal des révisions

| Date | Section | Changement |
|---|---|---|
| 2026-12-01 | En-tête | Distinction entre la date de consultation de la doc (2026-11-28) et celle du relevé des citations (2026-11-30). |
| 2026-12-01 | 3.2 | Node 24 imposé au développement par `devEngines.runtime`. |
| 2026-12-01 | 3.3, 4 | Le core est publié avec le CLI, en versions alignées, comme API interne ; deux alternatives écartées (bundler, `bundledDependencies`). |
| 2026-12-01 | 3.4 | CMD002 ne traite que les jetons qui ressemblent à un fichier ; la ponctuation finale reste signalée, avec un indice. |
| 2026-12-01 | 3.5 | Test d'architecture étendu (écritures, déterminisme), barrières de la gate 3 testées, parité ESLint, méta-tests des invariants 6 et 8. |
| 2026-12-01 | 3.1 | `--version` : un manifeste illisible donne le code `2` (erreur d'exécution), et non un rejet non géré. |
| 2026-12-01 | 6 | Preuves des gates 0, 3, 5 et 6 précisées (`pnpm verify`, `test/barriers.test.ts`, `test/dogfood.test.ts`, procédure de pack). |
| 2026-12-01 | 7 | Questions 2 (Windows et Linux) et 3 (messages en anglais) tranchées ; question 6 (CI) ajoutée. |
| 2026-12-01 | 3.6, 7 | Premier jeu de règles simplifié en `MEM001` (fichier trop long), `MEM002` (section vide) et `MEM003` (structure minimale absente), à préciser à l'implémentation ; question 7 ajoutée. |
| 2026-12-01 | 3.1, 3.3, 6, 8 | Alignement sur le code : options `--help` et `--version` listées ; dépendance unique du core précisée ; gate 5 et verdict adaptés à la suppression du CLAUDE.md du dépôt. |
| 2026-12-02 | 6, 8 | Le dépôt a de nouveau un CLAUDE.md : la gate 5 l'analyse sous `--fail-on warn` et attend zéro diagnostic. |
| 2026-12-02 | 3.1 | `scan` accepte plusieurs chemins, dossiers ou fichiers ; chemins du rapport relatifs au répertoire de travail ; erreurs de lecture reformulées (phase 1 de `tranche-verticale.md`). |
| 2026-12-02 | 3.6 | Décisions de parsing : titres de premier niveau exposés par `ParsedFile`, frontmatter ignoré, contenu des sections reporté à `MEM002`, offsets corrigés en présence d'un BOM (phase 2). |
| 2026-12-02 | 3.6, 7 | Question 7 tranchée (les règles MEM complètent les règles `CMD` et `SEC`) ; citations, sévérités et définitions de `MEM001` à `MEM003` ; blocs de premier niveau dans `ParsedFile` ; activation des règles reportée à la phase 5. |
| 2026-12-02 | 3.1, 3.6, 6 | Règles MEM activées (phase 4) : code `1` par défaut sans les trois sections de `MEM003` ; texte cité nettoyé par `printable` dans `MEM002` et `CMD002` ; fixtures de la gate 2 complétées des trois sections. |
| 2026-12-02 | 3.6, 6, 8 | Phase 5 : fixtures saines, CRLF et cas limites des règles MEM ; limites assumées figées par des tests ; `pnpm verify` refuse d'écrire un snapshot (`--update=none`) ; gates 2 et 4 complétées ; tranche verticale livrée. |
