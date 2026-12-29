// Remembers the tools of this version, so that the tests can tell if a later one breaks agents that
// still have them. Run it when the version in package.json changes: npm run tools:release
import { readFileSync, writeFileSync } from 'node:fs'
import { breaks, readTools } from './tool-changes.mjs'

const FILE = new URL('released-tools.json', import.meta.url)
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const tools = await readTools()
let before = {}
try {
  before = JSON.parse(readFileSync(FILE, 'utf8')).tools
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
const problems = breaks(before, tools)
if (problems.length > 0 && !process.argv.includes('--anyway')) {
  console.error(
    `Agents with the tools of the last release would have trouble:\n${problems.join('\n')}`,
  )
  process.exit(1)
}
const lines = Object.entries(tools).map(([name, tool]) => `"${name}":${JSON.stringify(tool)}`)
writeFileSync(FILE, `{"version":"${version}","tools":{\n${lines.join(',\n')}\n}}\n`)
console.log(`Remembered ${lines.length} tools of version ${version}.`)
