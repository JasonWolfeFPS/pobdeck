import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const tokensCss = readFileSync(
  path.join(import.meta.dirname, '..', 'src', 'styles', 'tokens.css'),
  'utf8',
)

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

function varsIn(selectorPattern) {
  const vars = {}
  for (const match of tokensCss.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
    const selector = match[1].trim()
    if (!selectorPattern.test(selector)) continue
    for (const [, name, value] of match[2].matchAll(/(--pds-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      vars[name] = value.trim()
    }
  }
  return vars
}

const refs = varsIn(/^:root$/)
function resolve(tokens, name) {
  const raw = tokens[name] ?? refs[name]
  assert.ok(raw, `Missing token ${name}`)
  const ref = /^var\((--pds-[a-z0-9-]+)\)$/.exec(raw)
  return ref ? resolve(tokens, ref[1]) : raw
}

const lightBase = varsIn(/\[data-theme='light'\]/)
const darkBase = varsIn(/\[data-theme='dark'\]/)
const funLight = varsIn(/^\[data-theme='fun'\]$/)
const funDark = varsIn(/^\[data-theme='fun'\]\.dark$/)

const builtInThemes = [
  ['Corporate Light', { ...lightBase }],
  ['Corporate Dark', { ...lightBase, ...darkBase }],
  ['Fun Light', { ...lightBase, ...funLight }],
  ['Fun Dark', { ...lightBase, ...darkBase, ...funLight, ...funDark }],
]

test('built-in themes keep --pds-primary visible around, and readable on, --pds-selected', () => {
  for (const [name, tokens] of builtInThemes) {
    const surface = resolve(tokens, '--pds-surface')
    const raised = resolve(tokens, '--pds-surface-raised')
    const selected = resolve(tokens, '--pds-selected')
    const border = resolve(tokens, '--pds-primary')
    const foreground = resolve(tokens, '--pds-foreground')
    const muted = resolve(tokens, '--pds-muted-foreground')

    assert.ok(
      contrast(border, surface) >= 3,
      `${name}: --pds-primary (${border}) vs --pds-surface (${surface}) < 3:1`,
    )
    assert.ok(
      contrast(border, raised) >= 3,
      `${name}: --pds-primary (${border}) vs --pds-surface-raised (${raised}) < 3:1`,
    )
    assert.ok(
      contrast(border, selected) >= 4.5,
      `${name}: --pds-primary (${border}) vs --pds-selected (${selected}) < 4.5:1`,
    )
    assert.ok(
      contrast(foreground, selected) >= 4.5,
      `${name}: --pds-foreground (${foreground}) vs --pds-selected (${selected}) < 4.5:1`,
    )
    assert.ok(
      contrast(muted, selected) >= 4.5,
      `${name}: --pds-muted-foreground (${muted}) vs --pds-selected (${selected}) < 4.5:1`,
    )
  }
})

test('Fun dark separates --pds-selected from --pds-surface-raised', () => {
  const tokens = { ...lightBase, ...darkBase, ...funLight, ...funDark }
  assert.notEqual(resolve(tokens, '--pds-selected'), resolve(tokens, '--pds-surface-raised'))
})
