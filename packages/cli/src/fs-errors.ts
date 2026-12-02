/**
 * Raisons lisibles des erreurs de système de fichiers. Le message brut de Node n'est
 * jamais affiché : il contient des chemins absolus et du texte qui dépend de la plateforme.
 */
const REASONS: ReadonlyMap<string, string> = new Map([
  ["EACCES", "permission denied"],
  ["EPERM", "permission denied"],
  ["EBUSY", "file is locked by another process"],
  ["ENOENT", "file disappeared during the scan"],
  ["EISDIR", "is a directory"],
  ["EMFILE", "too many open files"],
  ["ENFILE", "too many open files"],
  ["ELOOP", "too many symbolic links"],
]);

/** Raison courte, en anglais, d'après le champ `code` d'une erreur Node. */
export function describeFsError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : undefined;
  if (code === undefined) return "unexpected error";
  return REASONS.get(code) ?? `unexpected error (${code})`;
}
