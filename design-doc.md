# claudoscope : Design Doc

> Documentation de référence consultée le 2026-11-28 : `code.claude.com/docs/en/memory` et `code.claude.com/docs/en/best-practices`.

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

- Une seule commande : `claudoscope scan [chemin]`. Sans chemin, elle analyse le répertoire courant.
- Fichiers analysés : `./CLAUDE.md` **et** `./.claude/CLAUDE.md`, s'ils existent. *La doc dit seulement que le fichier projet peut se trouver à l'un ou l'autre endroit, sans indiquer de priorité. Analyser les deux évite d'ignorer un fichier que Claude Code charge peut-être.*
- Aucun CLAUDE.md trouvé : code `0`, avec un message sur stderr. *Un dépôt sans CLAUDE.md n'est pas une configuration défectueuse.*
- La sortie terminal indique, pour chaque diagnostic : `fichier:ligne:colonne`, la règle, la sévérité et le message. Elle est triée par fichier, puis ligne, puis règle.
- Options :
  - `--format text|json` (`text` par défaut). Le JSON porte un champ `schemaVersion`.
  - `--fail-on error|warn` (`error` par défaut).
- Codes de sortie :

| Code | Signification |
|---|---|
| `0` | Aucun diagnostic n'atteint le seuil |
| `1` | Au moins un diagnostic atteint le seuil |
| `2` | Erreur d'usage ou erreur d'exécution |

*Justification :* `--fail-on` laisse la CI choisir sa tolérance, sans code de sortie supplémentaire à connaître.

### 3.2 Stack

| Choix | Décision | Justification |
|---|---|---|
| Langage | TypeScript strict | Des types exacts sur le modèle évitent les règles qui se trompent sans bruit. |
| Runtime | Node.js ≥ 24 (champ `engines`) | Node 20 n'est plus maintenu depuis avril 2026 ; la v24 est une LTS maintenue jusqu'en avril 2028. |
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

Un workspace pnpm à deux paquets. La frontière est vérifiée à trois niveaux (invariant 1) : le graphe de dépendances (`core` ne dépend de rien), ESLint, et TypeScript (`core` est compilé avec `"types": []`, donc sans les types Node).

```
packages/cli/   ──>  packages/core/
 claudoscope          @claudoscope/core (privé)
 (fs, process)        (pur : parse → rules → report)
```

| Paquet | Responsabilité | Interdits |
|---|---|---|
| `packages/core` (`@claudoscope/core`) | Reçoit un `ScanInput` en mémoire et retourne des `Finding[]`, puis le rendu texte ou JSON. | Aucun `fs`, `process`, réseau ni horloge. Une seule dépendance : `mdast-util-from-markdown`. |
| `packages/cli` (`claudoscope`, porte le `bin`) | Découvre les fichiers, les lit, teste si les cibles d'import existent, appelle le core, écrit la sortie, fixe le code. | Aucune écriture dans le dépôt analysé. |

- **Le contrat d'entrée du core** : `ScanInput = { files: { path, content }[], existingPaths: string[] }`.
  - Le CLI vérifie lui-même que les cibles d'import relatives existent et transmet le résultat dans `existingPaths`.
  - Le core n'a donc jamais besoin du disque.
- **Le modèle de règle** : `{ id, severity, docs (une ligne), source: { url, section, citation, relevé } | { sécurité: justification }, check(ctx) → Finding[] }`.
- **Les surfaces futures** (Action CI, plugin Claude Code, LSP) consomment `@claudoscope/core`. Le core ne dépend jamais d'une surface. Il reste privé et sera publié quand une deuxième surface existera.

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
- *Test d'architecture* (`test/architecture.test.ts`) : il lit les imports (statiques, réexports, `import()`) et les identifiants du code de chaque `packages/*/src` avec l'API de TypeScript. Il refuse un module Node intégré ou une surface dans le core, `child_process` partout, et toute API d'écriture disque (`writeFile`, `mkdir`, `rm`…) partout.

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
| 0 | Création du dépôt | Sur un clone propre, sous Node 24 : `pnpm install`, le lint ESLint, le build et les tests passent. |
| 1 | Core minimal | Un test Vitest exécute `CMD001` sur un contenu en mémoire et produit le finding attendu. |
| 2 | Tranche verticale | Sur les fixtures, `claudoscope scan` donne : sain → `0` ; CLAUDE.md de 201 lignes → `CMD001`, avec `0` par défaut et `1` sous `--fail-on warn` ; import cassé → `CMD002` et `1` ; import cassé dans un bloc de code → rien ; `./CLAUDE.md` et `./.claude/CLAUDE.md` présents → les deux sont analysés. Les snapshots texte et JSON sont stables. |
| 3 | Invariants | Un import de `fs` ajouté dans `packages/core` fait échouer ESLint, le typecheck et le test d'architecture. Le test échoue aussi si un paquet importe `child_process`. Un test échoue si une règle n'a pas de source. Deux exécutions donnent une sortie identique à l'octet près. |
| 4 | Jeu de règles v1 | `CMD003` et `SEC001` passent sur leurs fixtures. Le snapshot de `SEC001` ne contient pas la valeur du secret. |
| 5 | Dogfooding | claudoscope analyse son propre dépôt sans planter, et son CLAUDE.md passe le scan. |
| 6 | Publication (hors v1) | `npx claudoscope scan` fonctionne depuis un dépôt tiers vierge. |

## 7. Questions ouvertes

1. ~~Comment compter les lignes pour `CMD001` ?~~ Tranché le 2026-11-30 : lignes physiques, commentaires HTML compris (voir 3.4).
2. Windows est-il une cible obligatoire ? Si oui, les gates 2 et 3 doivent passer sous Windows et sous Linux, CRLF compris.
3. En quelle langue sont les messages du rapport (FR ou EN) ? Ce choix fige les snapshots.
4. Qui revérifie les citations quand la doc change, et à quel moment ?
5. Reporté : l'ordre d'extension après la v1 (`.claude/rules`, `settings.json`, `.mcp.json`, `CLAUDE.local.md`, sous-dossiers) et le suivi récursif des imports.

## 8. Verdict final

**Prêt pour création du dépôt : oui.**
Le nom, la licence, le runtime, le gestionnaire de paquets, l'outillage (lint, tests, build) et la structure sont tranchés. Les questions ouvertes portent sur les gates 2 et 3, pas sur la création du dépôt.
