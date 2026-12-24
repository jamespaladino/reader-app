#!/usr/bin/env node
// UI checks for the structure rules: tokens instead of hard-coded colours,
// no inline styling, no one-off sizes. Plain Node, no model calls.
//
// Errors fail the check. Warnings are listed but pass.
// To allow one line on purpose, add the comment  ui-allow: <reason>  to it.

import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const SCAN = ["src", "app", "components"].map((d) => path.join(ROOT, d)).filter((d) => fs.existsSync(d))
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".next", "ui"]) // components/ui is shadcn's own code
const CODE = /\.(tsx|jsx|ts|js)$/
const STYLES = /\.css$/

// The main CSS file (from components.json) is where tokens live, so colours are allowed there.
let tokenCss = null
try {
  const css = JSON.parse(fs.readFileSync(path.join(ROOT, "components.json"), "utf8")).tailwind?.css
  if (css) tokenCss = path.resolve(ROOT, css)
} catch {}

const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(\s*[\d.]/
const UTILITY = "(?:bg|text|border|ring|outline|fill|stroke|from|via|to|shadow|decoration|divide|placeholder|caret|accent)"
const PALETTE = "(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)"

const rules = [
  {
    level: "error",
    test: (line, file) => CODE.test(file) && new RegExp(`\\b${UTILITY}-\\[[^\\]]*(?:#|rgb|hsl|oklch|oklab)`).test(line),
    message: "Hard-coded colour in a class. Use a token (bg-muted, text-muted-foreground, border-border).",
  },
  {
    level: "error",
    test: (line, file) => CODE.test(file) && new RegExp(`\\b${UTILITY}-${PALETTE}(?:-\\d{2,3})?\\b`).test(line),
    message: "Tailwind palette colour. Use a token instead, so colour stays in one place.",
  },
  {
    level: "error",
    test: (line, file) => CODE.test(file) && /style=\{\{[^}]*\b(?:color|background|backgroundColor|borderColor|fontFamily|fontSize|fontWeight)\s*:/.test(line),
    message: "Inline style for colour or type. Use classes and tokens.",
  },
  {
    level: "error",
    test: (line, file) => CODE.test(file) && /["'`]\s*#[0-9a-fA-F]{3,8}\s*["'`]/.test(line),
    message: "Colour literal in code. Use a CSS variable token.",
  },
  {
    level: "error",
    test: (line, file) => STYLES.test(file) && COLOR_LITERAL.test(line),
    message: "Colour literal outside the token file. Define it as a token there.",
  },
  {
    level: "error",
    test: (line, file) => STYLES.test(file) && /font-family\s*:/.test(line),
    message: "font-family outside the token file. Set type once, in --font-sans.",
  },
  {
    level: "warning",
    test: (line, file) => CODE.test(file) && /\b(?:text|leading|tracking)-\[\d/.test(line),
    message: "One-off type size. Prefer the type scale (text-sm, text-base, …).",
  },
  {
    level: "warning",
    test: (line, file) => CODE.test(file) && /\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-\[\d/.test(line),
    message: "One-off spacing. Prefer the spacing scale.",
  },
  {
    level: "warning",
    test: (line, file) => CODE.test(file) && /\b(?:shadow-(?:md|lg|xl|2xl)|bg-gradient-|bg-linear-|animate-(?!spin|pulse))/.test(line),
    message: "Decoration (shadow, gradient, animation). Fine in the style pass, not the structure pass.",
  },
]

function files(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...files(path.join(dir, entry.name)))
    } else if (CODE.test(entry.name) || STYLES.test(entry.name)) {
      out.push(path.join(dir, entry.name))
    }
  }
  return out
}

const findings = []
for (const file of SCAN.flatMap(files)) {
  if (file === tokenCss || file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue
  const lines = fs.readFileSync(file, "utf8").split("\n")
  lines.forEach((line, i) => {
    if (line.includes("ui-allow")) return
    for (const rule of rules) {
      if (rule.test(line, file)) {
        findings.push({ ...rule, file: path.relative(ROOT, file), line: i + 1, text: line.trim().slice(0, 100) })
      }
    }
  })
}

const errors = findings.filter((f) => f.level === "error")
const warnings = findings.filter((f) => f.level === "warning")
for (const f of [...errors, ...warnings]) {
  console.log(`${f.level === "error" ? "✗" : "!"} ${f.file}:${f.line}  ${f.message}\n    ${f.text}`)
}
console.log(`\nUI check: ${errors.length} error${errors.length === 1 ? "" : "s"}, ${warnings.length} warning${warnings.length === 1 ? "" : "s"}.`)
process.exit(errors.length ? 1 : 0)
