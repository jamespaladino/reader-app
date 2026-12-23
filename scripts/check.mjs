#!/usr/bin/env node
// npm run check: runs every check, even after one fails, then lists what failed.
// The same command runs in the Stop hook, at gate submit and in CI.

import { spawnSync } from "node:child_process"
import fs from "node:fs"

const ORDER = ["typecheck", "lint", "test", "check:ui", "test:acceptance"]
const scripts = JSON.parse(fs.readFileSync("package.json", "utf8")).scripts ?? {}
const checks = ORDER.filter((name) => scripts[name])

const failed = []
for (const name of checks) {
  console.log(`\n── ${name} ──`)
  const result = spawnSync("npm", ["run", "--silent", name], { stdio: "inherit" })
  if (result.status !== 0) failed.push(name)
}

console.log(
  failed.length
    ? `\nChecks failed: ${failed.join(", ")} (${checks.length - failed.length} of ${checks.length} passed).`
    : `\nAll ${checks.length} checks passed: ${checks.join(", ")}.`,
)
process.exit(failed.length ? 1 : 0)
