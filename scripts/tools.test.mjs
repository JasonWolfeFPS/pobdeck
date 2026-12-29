import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { breaks, readTools } from './tool-changes.mjs'

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const released = read('released-tools.json')

test('agents that still have the tools of the last release can use this version', async () => {
  assert.deepEqual(breaks(released.tools, await readTools()), [])
})

test('the tools of this version are remembered', () => {
  const { version } = read('../package.json')
  assert.equal(released.version, version, 'Run npm run tools:release')
})

test('a change that would break agents is found, and an addition is not', () => {
  const tool = (input, output = {}) => ({
    add: {
      input: { type: 'object', properties: input, required: ['a'] },
      output: { type: 'object', properties: output, required: Object.keys(output) },
    },
  })
  const text = { type: 'string', maxLength: 10 }
  const kind = { type: 'string', enum: ['x', 'y'] }
  const before = tool({ a: text, kind }, { id: { type: 'string' } })
  const problems = (now) => breaks(before, now).join()
  const added = { a: { type: 'string' }, kind: { ...kind, enum: ['x', 'y', 'z'] }, b: text }
  assert.equal(problems(tool(added, { id: { type: 'string' }, more: text })), '')
  assert.match(problems({}), /add: is gone/)
  assert.match(problems(tool({ a: text }, { id: text })), /kind: is gone/)
  assert.match(problems(tool({ a: { ...text, maxLength: 5 }, kind }, { id: text })), /maxLength/)
  assert.match(problems(tool({ a: { type: 'number' }, kind }, { id: text })), /was string/)
  assert.match(problems(tool({ a: text, kind: { ...kind, enum: ['x'] } }, { id: text })), /"y"/)
  assert.match(problems(tool({ a: text, kind })), /id: is now needed/)
  const needs = tool({ a: text, kind, b: text }, { id: text })
  needs.add.input.required.push('b')
  assert.match(problems(needs), /b: is now needed/)
})
