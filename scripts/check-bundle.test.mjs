import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkBundle } from './check-bundle.mjs'

function makeFixture({
  entryJs = 'const cmd = "page_overview";',
  markdownTreeJs = 'export const readMarkdown = () => {};',
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pobdeck-bundle-check-'))
  mkdirSync(join(dir, 'pobdeck'), { recursive: true })
  mkdirSync(join(dir, 'client', 'assets'), { recursive: true })
  writeFileSync(join(dir, 'pobdeck', 'index.js'), 'const header = "Cf-Access-Jwt-Assertion";')
  writeFileSync(
    join(dir, 'client', 'index.html'),
    '<script type="module" src="/assets/index-abc123.js"></script>',
  )
  writeFileSync(join(dir, 'client', 'assets', 'index-abc123.js'), entryJs)
  writeFileSync(join(dir, 'client', 'assets', 'markdown-tree-def456.js'), markdownTreeJs)
  return dir
}

test('passes when initial entry and markdown-tree chunks are isolated', () => {
  const dir = makeFixture()
  try {
    assert.equal(checkBundle(dir), 4)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fails if write-only Markdown serializers leak into index or markdown-tree chunks', () => {
  const dir = makeFixture({
    entryJs: 'const cmd = "page_overview"; const opts = { tablePipeAlign: false };',
  })
  try {
    assert.throws(() => checkBundle(dir), /tablePipeAlign/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  const mdDir = makeFixture({
    markdownTreeJs: 'throw new Error("Cannot handle unknown node");',
  })
  try {
    assert.throws(() => checkBundle(mdDir), /mdast-util-to-markdown/)
  } finally {
    rmSync(mdDir, { recursive: true, force: true })
  }
})

test('fails if deferred core screens or dialogs re-enter the index chunk', () => {
  const dir = makeFixture({
    entryJs: 'const cmd = "page_overview"; const screen = "A new day starts at";',
  })
  try {
    assert.throws(() => checkBundle(dir), /SettingsScreen/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
