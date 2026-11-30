#!/usr/bin/env node
import process from "node:process";
import { run } from "./main.js";

// Seul fichier qui touche `process` : il branche l'environnement et fixe le code de sortie.
process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
});
