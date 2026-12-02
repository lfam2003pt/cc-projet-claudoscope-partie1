# Plan d'implémentation : phase 2, parsing Markdown

> Phase 2 de `tranche-verticale.md`. `design-doc.md` (révision 1) fait foi : il est mis à jour à l'étape 1, avant le code.

## Contexte

Les règles `MEM002` et `MEM003` (phase 3) ont besoin des titres du fichier. Aujourd'hui, `parseFile` (`packages/core/src/markdown.ts`) construit l'arbre mdast, en extrait les zones littérales, puis le jette.

Décisions prises :

1. **Frontmatter : ignoré.** Le core le détecte lui-même, sans extension du parseur ni nouvelle dépendance. Ce qu'il contient ne produit aucun titre.
2. **Titres imbriqués : ignorés.** Seuls les titres de premier niveau du document comptent. Un titre dans une citation (`> # …`) ou un élément de liste (`- # …`) n'est pas un titre de section.
3. **Contenu entre deux titres : reporté.** La phase 2 n'expose que les titres. Ce qu'il y a entre deux titres sera ajouté avec la spec de `MEM002` (phase 3), qui en est la seule utilisatrice.
4. **Sous-titre seul : reporté** à la spec de `MEM002`.

La sonde du parseur a révélé un défaut existant, corrigé dans cette phase. Quand le contenu commence par un BOM, `fromMarkdown` le retire et ses offsets sont décalés d'un caractère par rapport au contenu reçu. Le CLI retire déjà le BOM, donc rien n'est visible aujourd'hui ; mais un appel direct à `scan()` avec un BOM décalerait les zones littérales, et décalerait les titres.

## Comportement visé

### Nouveau champ de `ParsedFile`

```ts
/** Niveau d'un titre Markdown. */
export type HeadingDepth = 1 | 2 | 3 | 4 | 5 | 6;

export interface Heading {
  readonly depth: HeadingDepth;
  /** Texte brut du titre, sans les `#` ni la mise en forme, non normalisé. */
  readonly text: string;
  /** Offset du début du titre dans le contenu reçu. */
  readonly offset: number;
  /** Ligne et colonne, calculées par `positionAt` comme pour les autres diagnostics. */
  readonly line: number;
  readonly column: number;
}

export interface ParsedFile {
  // … champs existants inchangés …
  /** Titres de premier niveau, dans l'ordre du document, hors frontmatter. */
  readonly headings: readonly Heading[];
}
```

- **Types maison, pas les types mdast.** `@types/mdast` n'est qu'une dépendance de développement du core. Exposer des nœuds mdast dans les déclarations publiques les rendrait dépendantes d'un paquet de types absent chez l'utilisateur.
- `Heading` et `HeadingDepth` sont exportés par `packages/core/src/index.ts`, comme `ParsedFile`.
- C'est un ajout : ni le JSON du rapport ni `SCHEMA_VERSION` ne changent.

### Titres retenus

- Uniquement les nœuds `heading` **enfants directs de la racine** de l'arbre. Les titres soulignés (`===`, `---`) comptent comme les titres `#` : mdast les produit de la même façon.
- Les titres dans un bloc de code ou un commentaire HTML n'existent pas pour le parseur : rien à faire.
- **Texte :** concaténation des valeurs des nœuds `text` et `inlineCode` descendants, en parcourant emphase, gras, liens, etc. Les autres nœuds (HTML inline, images) sont ignorés.
  - Pas de `mdast-util-to-string` : il est installé comme dépendance transitive, mais l'importer ferait une dépendance fantôme, refusée par pnpm et par `test/packages.test.ts` (une seule dépendance pour le core).
  - Le texte est livré **brut** : pas de passage en minuscules, ni de retrait d'accents ou d'espaces. La normalisation appartient à `MEM003`.
- Un titre vide (`#` seul) est gardé, avec `text: ""`.

### Frontmatter

- **Reconnu si**, et seulement si, la première ligne du contenu (après un éventuel BOM) est exactement `---`, et qu'une ligne exactement `---` la ferme plus loin. Les fins de ligne LF, CRLF et CR sont acceptées.
- Sans ligne fermante, il n'y a pas de frontmatter : le `---` reste un séparateur et le reste est analysé normalement.
- Les titres dont l'offset tombe dans le frontmatter sont écartés. Le parseur y voit typiquement un titre de niveau 2 souligné (`paths: x` suivi de `---`).
- *Choix du projet* : la doc de Claude Code n'en parle pas pour un CLAUDE.md. Mais depuis la phase 1, un fichier de n'importe quel nom peut être analysé, et les fichiers de `.claude/rules/` en ont un.
- **Hors périmètre :** les zones littérales et les imports ne changent pas. Un `@chemin` dans le frontmatter reste analysé par `CMD002`, comme aujourd'hui.
- La détection reste **interne** à `markdown.ts`. Elle n'est pas exposée dans `ParsedFile` tant qu'aucune règle n'en a besoin.

### BOM

- `parseFile` calcule un décalage : `1` si le contenu commence par un BOM, `0` sinon. Il l'ajoute à tous les offsets fournis par mdast, pour les zones littérales comme pour les titres.
- Les offsets de `ParsedFile` désignent donc toujours le contenu reçu, et les colonnes restent justes.

## Étapes

1. **Documentation d'abord**
   - `design-doc.md` :
     - section 3.6 : les décisions (frontmatter ignoré, titres de premier niveau seulement, contenu et sous-titre seul reportés à `MEM002`) ;
     - section 9 : une ligne de journal.
   - `tranche-verticale.md` : réponses aux questions « à trancher » de la phase 2.
   - `CLAUDE.md` : la phrase sur `mdast-util-from-markdown`, qui servira aussi à extraire les titres.

2. **`packages/core/src/markdown.ts`**
   - Types `HeadingDepth` et `Heading`, champ `headings` dans `ParsedFile`.
   - Un seul appel à `fromMarkdown` : l'arbre sert aux zones littérales **et** aux titres.
   - `bomShift(content)`, appliqué aux deux.
   - `frontmatterEnd(content, lineStarts)` : offset de fin du frontmatter, ou `0` s'il n'y en a pas. Il réutilise `computeLineStarts`.
   - `collectHeadings(tree, …)` : enfants directs de la racine de type `heading`, hors frontmatter, avec texte et position.
   - `headingText(node)` : concaténation récursive décrite plus haut.

3. **`packages/core/src/index.ts`** : exporter `type Heading` et `type HeadingDepth`.

4. **Tests**, détaillés plus bas.

5. **`pnpm verify`.**

## Tests

Nouveau fichier : `packages/core/test/markdown.test.ts`. Il appelle `parseFile` directement, sur des contenus en mémoire.

| Cas | Attendu |
|---|---|
| `#` à `######` | Six titres, niveaux 1 à 6 |
| `Title` / `===` et `Sub` / `---` | Deux titres, niveaux 1 et 2 |
| `## Sub ##` | Texte `Sub` |
| ``## The `scan` *command*`` | Texte ``The scan command`` |
| `#` seul | Titre de niveau 1, texte vide |
| Titre dans un bloc de code ou un commentaire HTML | Aucun titre |
| `> # Quote` et `- # Item` | Aucun titre (premier niveau seulement) |
| Frontmatter `---` / `paths: x` / `---`, puis `# Title` | Un seul titre, `Title`, ligne 4 |
| Frontmatter en CRLF | Même résultat |
| `---` sans ligne fermante, puis `# Title` | Pas de frontmatter : `Title` est gardé |
| `---` plus loin dans le fichier (séparateur) | Aucun effet sur les titres |
| Titres consécutifs, titre en dernière ligne sans saut de ligne final | Tous gardés, positions justes |
| CRLF : `# A` / ligne vide / `## B` | `B` en ligne 3, colonne 1 |
| BOM, puis `# Title` / ligne vide / `## Next` | `Next` à l'offset 10, ligne 3, colonne 1 |
| BOM, puis `` `x` `` | `literalRanges` vaut `[{ start: 1, end: 4 }]`, et non `[{ start: 0, end: 3 }]` (non-régression du décalage) |
| Fichier vide | `headings: []` |

**Tests existants :**
- les tests des règles `CMD` et `SEC`, les snapshots du CLI et le dogfooding ne doivent pas bouger ;
- aucune règle n'est ajoutée, donc `test/rules-coverage.test.ts` et `rules.test.ts` ne sont pas concernés.

## Fichiers touchés

- `packages/core/src/markdown.ts`, `packages/core/src/index.ts`.
- `packages/core/test/markdown.test.ts` (nouveau).
- `design-doc.md`, `tranche-verticale.md`, `CLAUDE.md`.
- Aucun fichier du CLI, aucune config, aucun garde-fou.

## Invariants à surveiller

- **Core pur :**
  - aucune nouvelle dépendance ;
  - aucun module Node ;
  - ni `process`, ni `Date`, ni `toLocale*` (ESLint, typecheck sans types Node, test d'architecture).
- **Déterminisme :** l'ordre des titres est celui du document. Il n'y a aucun tri.
- **Commentaires** en français. Aucun message visible n'est ajouté dans cette phase.

## Risques

- **Faux frontmatter.** Un fichier qui commence par un séparateur `---` et contient un autre `---` plus loin serait pris pour un frontmatter : les titres entre les deux seraient ignorés. C'est rare en tête d'un CLAUDE.md, et assumé. Le cas est documenté par un test.
- **Correction du BOM.** Elle change les offsets des zones littérales pour un appel direct au core avec BOM. Aucun test actuel ne figeait l'ancien comportement, qui était faux.

## Vérification

```powershell
pnpm vitest run packages/core/test/markdown.test.ts
```

```powershell
pnpm verify
```

Attendu : tout est vert, aucun snapshot modifié, et le scan du dépôt rend `0 problems`.
