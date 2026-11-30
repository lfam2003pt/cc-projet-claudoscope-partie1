# claudoscope

Linter déterministe pour les fichiers qui encadrent un agent Claude Code (`CLAUDE.md` en v1). Voir [design-doc.md](design-doc.md).

## Usage

```sh
claudoscope scan [path] [--format text|json] [--fail-on error|warn]
```

Analyse `./CLAUDE.md` et `./.claude/CLAUDE.md` s'ils existent. Codes de sortie : `0` aucun diagnostic n'atteint le seuil, `1` au moins un l'atteint, `2` erreur d'usage ou d'exécution.

| Règle | Signale | Sévérité |
|---|---|---|
| `CMD001` | Un CLAUDE.md de plus de 200 lignes | warn |
| `CMD002` | Un import relatif `@chemin` dont la cible n'existe pas (hors code) | error |
| `CMD003` | Une arborescence de fichiers recopiée (`├──`, `└──`) | warn |
| `SEC001` | Un secret en clair d'un format connu ; le rapport ne recopie jamais la valeur | error |

## Structure

| Paquet | Rôle |
|---|---|
| `packages/core` (`@claudoscope/core`) | Cœur pur : aucune entrée/sortie, une seule dépendance (parseur Markdown). |
| `packages/cli` (`claudoscope`) | Ligne de commande : lit le disque, appelle le core, fixe le code de sortie. |

## Développement

Prérequis : Node.js ≥ 24 et pnpm.

```sh
pnpm install          # Résout le workspace et lie @claudoscope/core au CLI
pnpm run lint         # Exécute ESLint sur le monorepo, sans erreur attendue
pnpm run typecheck    # Vérifie les deux packages sans émettre de fichiers
pnpm run test         # Exécute les tests du core, du CLI et d'architecture
pnpm run build        # Compile les packages et produit leurs dossiers dist
node packages/cli/dist/index.js --help   # Lance le binaire compilé, code 0 attendu
pnpm run claudoscope  # Raccourci de `node packages/cli/dist/index.js scan` (après build)
```

## Licence

MIT
