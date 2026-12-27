import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const folder = path.join(import.meta.dirname, '..', 'src', 'modules', 'room')
const read = (file) => readFileSync(path.join(folder, file), 'utf8')
const character = await import('../src/modules/room/scene/character.js')
const { check } = await import('../src/modules/room/scene/measure.js')

test('the directions explain everything that a character file can have', () => {
  const text = read('directions.md')
  const { FINISHES, PATTERNS, SHAPES, COMMON_SETTINGS } = character
  const names = [
    ...FINISHES,
    ...PATTERNS,
    ...Object.keys(SHAPES),
    ...Object.values(SHAPES).flatMap(Object.keys),
    ...COMMON_SETTINGS,
  ]
  assert.deepEqual(
    names.filter((name) => !text.includes(`\`${name}\``) && !text.includes(`"${name}"`)),
    [],
  )
})

for (const name of ['jolly', 'fox']) {
  const file = () => JSON.parse(read(`scene/characters/${name}.json`))

  test(`${name}: nothing is wrong with it, and nothing looks wrong`, () => {
    const { problems, warnings } = check(file())
    assert.deepEqual([...problems, ...warnings], [])
  })

  test(`${name}: a tidied copy is the same character`, () => {
    const first = character.readCharacter(file()).character
    const copy = JSON.parse(JSON.stringify(character.toFile(first)))
    assert.deepEqual(character.readCharacter(copy), { character: first, problems: [] })
  })
}

test('a part that floats is found', () => {
  const file = JSON.parse(read('scene/characters/fox.json'))
  const part = file.parts.find(({ name }) => name.includes('ear'))
  part.at = [0.6, 1.3, 0]
  const { problems } = check(file)
  assert.ok(
    problems.some((problem) => /touches nothing/.test(problem)),
    problems.join('\n'),
  )
})
