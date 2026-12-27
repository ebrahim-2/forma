import { buildSync } from 'esbuild'
import { readFileSync, writeFileSync, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { validateResult } from '../evaluation/study/contract.ts'

// Read a single blank review sheet. No run mappings, paths or provider details
// are ever part of the participant bundle.
const text = z.string().min(1).max(4000)
const assignment = z.strictObject({
  participant: z.string().regex(/^P(?:\d{3}|1000)$/),
  sessions: z
    .array(
      z.strictObject({
        brief: z.string().regex(/^[a-z0-9-]+$/),
        title: text,
        task: text,
        reason: z.null(),
        trials: z
          .array(
            z.strictObject({
              label: z.enum(['A', 'B', 'C']),
              variant: text,
              completedUnaided: z.null(),
              recovered: z.null(),
              lostInputs: z.null(),
              successfulSeconds: z.null(),
              rank: z.null(),
              blockers: z.null(),
            })
          )
          .length(3)
          .refine((rows) => new Set(rows.map((row) => row.label)).size === 3),
      })
    )
    .refine(
      (rows) => [6, 8].includes(rows.length) && new Set(rows.map((row) => row.brief)).size === rows.length
    ),
})
function read(file: string) {
  const st = lstatSync(file)
  if (!st.isFile() || st.size > 2_000_000) throw Error('Expected a local JSON file under 2 MB')
  return JSON.parse(readFileSync(file, 'utf8'))
}
const resource = (name: string) => fileURLToPath(new URL('../evaluation/study/' + name, import.meta.url))
const hash = (source: string) => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'"
export function makeStudy(input: string, out: string) {
  const sheet = assignment.parse(read(input))
  const data = JSON.stringify(sheet).replace(/</g, '\\u003c')
  const css = readFileSync(resource('study.css'), 'utf8').replace(/\r\n/g, '\n')
  const js = buildSync({
    entryPoints: [resource('form.ts')],
    bundle: true,
    write: false,
    minify: true,
    target: 'es2020',
    format: 'iife',
  }).outputFiles[0].text
  const policy = `default-src 'none'; script-src ${hash(js)}; style-src ${hash(
    css
  )}; base-uri 'none'; form-action 'none'`
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>Task journal · ${sheet.participant}</title>
<style>${css}</style></head>
<body><main><header><strong><span aria-hidden="true">▤</span> Task journal</strong><span>${sheet.participant} · Offline</span></header>
<div id="progress"></div><article></article><p id="message" role="alert"></p>
<footer><span>Keep notes anonymous. Nothing is sent online.</span><div id="controls"></div></footer>
<noscript>Enable JavaScript to complete this local journal.</noscript></main>
<script type="application/json" id="packet">${data}</script><script>${js}</script></body></html>`
  writeFileSync(out, html, { mode: 0o600, flag: 'wx' })
  return { participant: sheet.participant, html: out }
}
export function verifyStudy(input: string, result: string) {
  const sheet = validateResult(read(result), assignment.parse(read(input)), true)
  return { participant: sheet.participant, complete: true }
}
if (import.meta.main) {
  const [op, input, out] = process.argv.slice(2)
  try {
    if (!input || !out || !['make', 'verify'].includes(op))
      throw Error('Use study make <blank.json> <new.html> or study verify <blank.json> <results.json>')
    console.log(JSON.stringify(op === 'make' ? makeStudy(input, out) : verifyStudy(input, out)))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Study operation failed')
    process.exitCode = 1
  }
}
