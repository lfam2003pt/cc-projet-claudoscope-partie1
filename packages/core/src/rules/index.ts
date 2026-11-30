import type { Rule } from "../model.js";
import { cmd001 } from "./cmd001.js";
import { cmd002 } from "./cmd002.js";
import { cmd003 } from "./cmd003.js";
import { sec001 } from "./sec001.js";

/** Toutes les règles actives, avec leur sévérité par défaut. */
export const RULES: readonly Rule[] = [cmd001, cmd002, cmd003, sec001];
