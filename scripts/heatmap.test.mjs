import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const src = path.join(import.meta.dirname, '..', 'src')
const dashboardCss = readFileSync(path.join(src, 'styles', 'dashboard.css'), 'utf8')

test('heatmap CSS uses design tokens only for cell borders, off-day dashes, patterns, and focus ring', () => {
  const start = dashboardCss.indexOf('.deck-heatmap-scroll {')
  const end = dashboardCss.indexOf('/* A list with one of its things open at the side. */')
  assert.ok(start > -1 && end > start, 'Expected .deck-heatmap CSS block in dashboard.css')
  const block = dashboardCss.slice(start, end)

  assert.ok(block.includes('stroke-dasharray:'))
  assert.ok(block.includes('outline: 2px solid var(--pds-ring);'))
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(block), false)
})
