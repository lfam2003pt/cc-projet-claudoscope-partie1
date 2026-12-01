import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  collectImportTargets,
  formatJson,
  formatText,
  reachesThreshold,
  scan,
  type Severity,
} from "@claudoscope/core";
import { fileExistsExactCase, readClaudeFiles } from "./discover.js";

/** Environnement injecté : `run` ne touche jamais `process`, ce qui le rend testable. */
export interface Io {
  readonly cwd: string;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

/** Codes de sortie (design doc, section 3.1). */
export const EXIT_OK = 0;
export const EXIT_THRESHOLD = 1;
export const EXIT_USAGE = 2;

const FORMATS = ["text", "json"] as const;
const FAIL_ON = ["error", "warn"] as const satisfies readonly Severity[];

type Format = (typeof FORMATS)[number];

const HELP = `Usage: claudoscope scan [path] [options]

Lint the CLAUDE.md files of a repository (default path: current directory).

Options:
  --format <text|json>     Report format (default: text)
  --fail-on <error|warn>   Lowest severity that makes the exit code 1 (default: error)
  -h, --help               Show this help
  -v, --version            Show the version

Exit codes:
  0  no finding reaches the threshold
  1  at least one finding reaches the threshold
  2  usage or runtime error
`;

function isOneOf<T extends string>(value: string, allowed: readonly T[]): value is T {
  return (allowed as readonly string[]).includes(value);
}

function readVersion(): string {
  // `src/` et `dist/` sont tous deux un niveau sous la racine du paquet.
  const manifest: unknown = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  if (typeof manifest === "object" && manifest !== null && "version" in manifest && typeof manifest.version === "string") {
    return manifest.version;
  }
  throw new Error("package.json has no version");
}

function usageError(io: Io, message: string): number {
  io.stderr(`claudoscope: ${message}\nRun 'claudoscope --help' for usage.\n`);
  return EXIT_USAGE;
}

function scanCommand(io: Io, pathArgument: string, format: Format, failOn: Severity): number {
  const root = resolve(io.cwd, pathArgument);
  let isDirectory: boolean;
  try {
    isDirectory = statSync(root).isDirectory();
  } catch {
    return usageError(io, `path not found: ${pathArgument}`);
  }
  if (!isDirectory) return usageError(io, `not a directory: ${pathArgument}`);

  const files = readClaudeFiles(root);
  if (files.length === 0) {
    io.stderr(`claudoscope: no CLAUDE.md found in ${pathArgument}\n`);
  }

  const existingPaths = collectImportTargets(files).filter((target) => fileExistsExactCase(root, target));
  const findings = scan({ files, existingPaths });
  const report = { files: files.map((file) => file.path), findings };

  io.stdout(format === "json" ? formatJson(report) : formatText(report));
  return reachesThreshold(findings, failOn) ? EXIT_THRESHOLD : EXIT_OK;
}

export async function run(argv: readonly string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
        format: { type: "string", default: "text" },
        "fail-on": { type: "string", default: "error" },
      },
    });
  } catch (error) {
    return usageError(io, error instanceof Error ? error.message : String(error));
  }

  const { values, positionals } = parsed;

  if (values.help === true) {
    io.stdout(HELP);
    return EXIT_OK;
  }
  if (values.version === true) {
    // Un manifeste illisible est une erreur d'exécution : code 2, jamais un rejet non géré.
    try {
      io.stdout(`claudoscope ${readVersion()}\n`);
      return EXIT_OK;
    } catch (error) {
      io.stderr(`claudoscope: ${error instanceof Error ? error.message : String(error)}\n`);
      return EXIT_USAGE;
    }
  }
  const format = values.format;
  const failOn = values["fail-on"];
  if (!isOneOf(format, FORMATS)) {
    return usageError(io, `invalid --format '${format}' (expected: ${FORMATS.join(", ")})`);
  }
  if (!isOneOf(failOn, FAIL_ON)) {
    return usageError(io, `invalid --fail-on '${failOn}' (expected: ${FAIL_ON.join(", ")})`);
  }

  const [command, ...rest] = positionals;
  if (command === undefined) {
    return usageError(io, "missing command");
  }
  if (command !== "scan") {
    return usageError(io, `unknown command '${command}'`);
  }
  if (rest.length > 1) {
    return usageError(io, "scan accepts at most one path");
  }

  try {
    return scanCommand(io, rest[0] ?? ".", format, failOn);
  } catch (error) {
    io.stderr(`claudoscope: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT_USAGE;
  }
}
