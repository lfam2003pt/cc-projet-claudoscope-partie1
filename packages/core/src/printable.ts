/**
 * Mise en forme du texte qu'une règle recopie du fichier analysé dans son message.
 * Un diagnostic tient sur une ligne du rapport texte, et ne doit jamais piloter le terminal
 * qui l'affiche : ni saut de ligne, ni séquence d'échappement, ni réordonnancement bidirectionnel.
 */

/** Sauts de ligne et tabulations (NEL, U+2028 et U+2029 compris) : chaque suite devient une espace. */
const LINE_BREAKS: ReadonlySet<number> = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x85, 0x2028, 0x2029]);

/** Contrôles bidirectionnels, qui peuvent réordonner un texte à l'affichage. */
const BIDI_CONTROLS: ReadonlySet<number> = new Set([
  0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

/** Caractères de contrôle C0, DEL et C1. */
function isControl(code: number): boolean {
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
}

/** Code hexadécimal en majuscules, sur une largeur fixe : la sortie reste déterministe. */
function hex(code: number, width: number): string {
  return code.toString(16).toUpperCase().padStart(width, "0");
}

/**
 * Rend un texte tiré du fichier analysé affichable sur une seule ligne de rapport :
 * - sauts de ligne et tabulations : chaque suite devient une espace ;
 * - autres caractères de contrôle (C0, DEL, C1) : forme visible `\xHH` ;
 * - contrôles bidirectionnels : forme visible `\uHHHH`.
 */
export function printable(text: string): string {
  let result = "";
  let afterBreak = false;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (LINE_BREAKS.has(code)) {
      if (!afterBreak) result += " ";
      afterBreak = true;
      continue;
    }
    afterBreak = false;
    if (isControl(code)) result += `\\x${hex(code, 2)}`;
    else if (BIDI_CONTROLS.has(code)) result += `\\u${hex(code, 4)}`;
    else result += char;
  }
  return result;
}
