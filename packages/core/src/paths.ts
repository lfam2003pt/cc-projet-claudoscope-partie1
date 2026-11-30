/** Répertoire d'un chemin normalisé (`""` pour la racine). */
export function dirnameOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

/**
 * Résout `target` depuis `fromDir`, sans accès disque. Le résultat utilise des `/`,
 * sans `.` ; il garde les `..` qui sortent de la racine analysée.
 */
export function resolveRelative(fromDir: string, target: string): string {
  const segments: string[] = [];
  for (const segment of [...fromDir.split("/"), ...target.split("/")]) {
    if (segment === "" || segment === ".") continue;
    if (segment === ".." && segments.length > 0 && segments[segments.length - 1] !== "..") {
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.length === 0 ? "." : segments.join("/");
}
