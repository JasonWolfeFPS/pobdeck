import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const src = path.join(import.meta.dirname, '..', 'src')
const { contrast } = await import(pathToFileURL(path.join(src, 'shared', 'theme.ts')).href)

const tokensCss = readFileSync(path.join(src, 'styles', 'tokens.css'), 'utf8')
const dashboardCss = readFileSync(path.join(src, 'styles', 'dashboard.css'), 'utf8')

function resolveRef(varName) {
  const match = tokensCss.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})`))
  assert.ok(match, `Missing token ${varName}`)
  return match[1]
}

test('heatmap --pds-input-border meets 3:1 non-text contrast on --pds-surface in light and dark themes', () => {
  const lightContrast = contrast(resolveRef('--pds-ref-slate-500'), resolveRef('--pds-ref-white'))
  assert.ok(lightContrast >= 3, `Expected light contrast >= 3, got ${lightContrast.toFixed(2)}`)

  const darkContrast = contrast(resolveRef('--pds-ref-slate-400'), resolveRef('--pds-ref-navy-900'))
  assert.ok(darkContrast >= 3, `Expected dark contrast >= 3, got ${darkContrast.toFixed(2)}`)
})

test('heatmap CSS uses design tokens only for cell borders, off-day dashes, patterns, and focus ring', () => {
  const start = dashboardCss.indexOf('.deck-heatmap-scroll {')
  const end = dashboardCss.indexOf('/* A list with one of its things open at the side. */')
  assert.ok(start > -1 && end > start, 'Expected .deck-heatmap CSS block in dashboard.css')
  const block = dashboardCss.slice(start, end)

  assert.ok(block.includes('stroke: var(--pds-input-border);'))
  assert.ok(block.includes('stroke-dasharray:'))
  assert.ok(block.includes('outline: 2px solid var(--pds-ring);'))
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(block), false)
})
