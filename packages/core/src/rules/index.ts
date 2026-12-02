import type { Rule } from "../model.js";
import { cmd001 } from "./cmd001.js";
import { cmd002 } from "./cmd002.js";
import { cmd003 } from "./cmd003.js";
import { mem001 } from "./mem001.js";
import { mem002 } from "./mem002.js";
import { mem003 } from "./mem003.js";
import { sec001 } from "./sec001.js";

/** Toutes les règles actives, avec leur sévérité par défaut. */
export const RULES: readonly Rule[] = [cmd001, cmd002, cmd003, sec001];

/**
 * Règles MEM écrites et testées, mais pas encore actives. Leur ajout à `RULES` change les
 * tests du CLI, les snapshots, les codes de sortie et le dogfooding : c'est la phase 5 de
 * `tranche-verticale.md`.
 */
export const MEM_RULES: readonly Rule[] = [mem001, mem002, mem003];
