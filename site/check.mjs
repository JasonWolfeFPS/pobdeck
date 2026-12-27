/** Checks a character file: node check-character.mjs file.json */
import { readFileSync } from 'node:fs'
import { check } from '../src/modules/room/scene/measure.js'

const [, , path] = process.argv
let raw
try {
  raw = JSON.parse(readFileSync(path, 'utf8'))
} catch (error) {
  console.log(
    path
      ? `NOT READY\nfile: It is not valid JSON. ${error.message}`
      : 'Use: node check-character.mjs file.json',
  )
  process.exit(1)
}
const { problems, warnings, report, triangles } = check(raw)
const list = (title, lines) => {
  if (lines.length) console.log(`${title}:\n${lines.map((line) => `  ${line}`).join('\n')}\n`)
}
list('Where each part is', report)
list(`Look at these ${warnings.length}`, warnings)
list(`Fix these ${problems.length}`, problems)
console.log(
  problems.length
    ? 'NOT READY'
    : `READY: ${raw.parts.length} parts, ${Math.round(triangles / 1000)} thousand triangles`,
)
process.exitCode = problems.length ? 1 : 0
