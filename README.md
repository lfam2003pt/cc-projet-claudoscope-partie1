# claudoscope

Linter déterministe pour les fichiers qui encadrent un agent Claude Code (`CLAUDE.md` en v1). Voir [design-doc.md](design-doc.md).

## Usage

```sh
claudoscope scan [path...] [--format text|json] [--fail-on error|warn]
```

Chaque chemin est un dossier ou un fichier (le répertoire courant par défaut). Dans un dossier, analyse `CLAUDE.md` et `.claude/CLAUDE.md` s'ils existent ; un fichier passé est analysé quel que soit son nom. Codes de sortie : `0` aucun diagnostic n'atteint le seuil, `1` au moins un l'atteint, `2` erreur d'usage ou d'exécution.

| Règle | Signale | Sévérité |
|---|---|---|
| `CMD001` | Un CLAUDE.md de plus de 200 lignes | warn |
| `CMD002` | Un import relatif `@chemin` dont la cible n'existe pas (hors code). Seuls les jetons qui ressemblent à un fichier comptent : `./…`, `../…` ou une extension (`@types/node` ou `@team` sont ignorés) | error |
| `CMD003` | Une arborescence de fichiers recopiée (`├──`, `└──`) | warn |
| `SEC001` | Un secret en clair d'un format connu ; le rapport ne recopie jamais la valeur | error |
| `MEM001` | Un fichier de plus de 4 Mio, que Claude Code ne charge pas du tout | warn |
| `MEM002` | Une section vide : un titre sans contenu jusqu'au prochain titre de même niveau ou supérieur | warn |
| `MEM003` | Aucune section sur les commandes, l'architecture ou la vérification (titres reconnus en français et en anglais) ; un CLAUDE.md sans elles rend le code `1` par défaut | error |

## Structure

| Paquet | Rôle |
|---|---|
| `packages/core` (`@claudoscope/core`) | Cœur pur : aucune entrée/sortie, une seule dépendance (parseur Markdown). Publié avec le CLI, en versions alignées, comme API interne sans garantie semver. |
| `packages/cli` (`claudoscope`) | Ligne de commande : lit le disque, appelle le core, fixe le code de sortie. |

## Développement

Prérequis : pnpm. Le runtime est fourni par pnpm : le champ `devEngines` du `package.json` racine lui fait télécharger Node 24 et lancer les scripts avec, quel que soit le Node installé sur le poste (`pnpm exec node --version` affiche `v24.x`).

```sh
pnpm install          # Résout le workspace, installe Node 24 et lie @claudoscope/core au CLI
pnpm run lint         # Exécute ESLint sur le monorepo, sans erreur attendue
pnpm run typecheck    # Vérifie les deux packages sans émettre de fichiers
pnpm run test         # Exécute les tests du core, du CLI, d'architecture, de dogfooding et des manifestes
pnpm run build        # Compile les packages et produit leurs dossiers dist
pnpm run verify       # Tout ce qui précède, puis le scan du dépôt lui-même avec --fail-on warn
node packages/cli/dist/index.js --help   # Lance le binaire compilé, code 0 attendu
pnpm run claudoscope  # Raccourci de `node packages/cli/dist/index.js scan` (après build)
```

### Gate 0 : clone propre sous Node 24

Sans CI pour l'instant, la preuve est locale. Cloner dans un dossier **hors OneDrive** (la synchronisation verrouille `node_modules`) :

```powershell
git clone https://github.com/lfam2003pt/cc-projet-claudoscope-partie1.git "$env:TEMP\claudoscope-gate0"
cd "$env:TEMP\claudoscope-gate0"
pnpm install --frozen-lockfile
pnpm run verify
```

### Gate 6 : paquets publiables

La publication est hors v1 et les deux paquets restent `private`, mais leur contenu doit déjà s'installer depuis un dépôt vierge. Après `pnpm run build` :

```powershell
$out = "$env:TEMP\claudoscope-pack"
pnpm -r pack --pack-destination $out
mkdir "$env:TEMP\claudoscope-try"; cd "$env:TEMP\claudoscope-try"
npm init -y
npm install (Get-ChildItem $out -Filter *.tgz).FullName
npx claudoscope scan   # Code 0 attendu (aucun CLAUDE.md : message sur stderr)
```

Avant la sortie : retirer `private` des deux manifestes, et réserver l'organisation npm `@claudoscope` et le nom `claudoscope`.

## Licence

MIT
