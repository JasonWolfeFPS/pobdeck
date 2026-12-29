import { runnerImport } from 'vite'

const plain = (value, key) => {
  if (Array.isArray(value)) return value.map((each) => plain(each))
  if (typeof value !== 'object' || value === null) return value
  // Words can change freely. In a list of settings, one may be called description.
  const drop = key === 'properties' ? [] : ['description', '$schema', 'default']
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => !drop.includes(name))
      .map(([name, each]) => [name, plain(each, key === 'properties' ? undefined : name)]),
  )
}

/** What every tool takes and gives now, without the words that explain it. */
export async function readTools() {
  const { module } = await runnerImport('/src/worker/tool-schemas.ts', {
    configFile: false,
    logLevel: 'error',
  })
  return plain(module.toolSchemas(), 'properties')
}

const LIMITS = [
  ['maximum', 1],
  ['maxLength', 1],
  ['maxItems', 1],
  ['minimum', -1],
  ['minLength', -1],
  ['minItems', -1],
]
const list = (value) => (value === undefined ? [] : [value].flat())
const FITS = { integer: ['integer', 'number'] }

/** Says why something that `from` allows would be refused by `to`. Empty if nothing would be. */
function narrower(from, to, at) {
  if (from.anyOf || to.anyOf) {
    const choices = to.anyOf ?? [to]
    return (from.anyOf ?? [from]).flatMap((one) =>
      choices.some((other) => narrower(one, other, at).length === 0)
        ? []
        : [`${at}: one of its forms is no longer allowed`],
    )
  }
  const problems = []
  const types = list(to.type)
  if (
    types.length > 0 &&
    list(from.type).some((t) => !(FITS[t] ?? [t]).some((f) => types.includes(f)))
  )
    problems.push(`${at}: was ${list(from.type)} and is now ${types}`)
  const values = (schema) => schema.enum ?? ('const' in schema ? [schema.const] : null)
  const [had, has] = [values(from), values(to)]
  if (has && !had) problems.push(`${at}: now takes only some values`)
  for (const value of had ?? [])
    if (has && !has.includes(value))
      problems.push(`${at}: no longer takes ${JSON.stringify(value)}`)
  for (const [limit, sign] of LIMITS)
    if (to[limit] !== undefined && !((from[limit] - to[limit]) * sign <= 0) && !had)
      problems.push(`${at}: ${limit} is now ${to[limit]}`)
  for (const rule of ['pattern', 'format'])
    if (to[rule] !== undefined && to[rule] !== from[rule]) problems.push(`${at}: has a new ${rule}`)
  for (const name of to.required ?? [])
    if (!from.required?.includes(name)) problems.push(`${at}.${name}: is now needed`)
  for (const [name, schema] of Object.entries(from.properties ?? {}))
    if (to.properties?.[name])
      problems.push(...narrower(schema, to.properties[name], `${at}.${name}`))
  if (from.items && to.items) problems.push(...narrower(from.items, to.items, `${at}[]`))
  if (typeof from.additionalProperties === 'object' && typeof to.additionalProperties === 'object')
    problems.push(...narrower(from.additionalProperties, to.additionalProperties, `${at}{}`))
  return problems
}

function removed(before, now, at) {
  return Object.entries(before.properties ?? {}).flatMap(([name, schema]) =>
    now.properties?.[name]
      ? removed(schema, now.properties[name], `${at}.${name}`)
      : [`${at}.${name}: is gone`],
  )
}

/** Why an agent that still has the tools from `before` would have trouble with those of `now`. */
export function breaks(before, now) {
  return Object.entries(before).flatMap(([name, tool]) => {
    if (!now[name]) return [`${name}: is gone`]
    return [
      ...narrower(tool.input, now[name].input, `${name} takes`),
      ...removed(tool.input, now[name].input, `${name} takes`),
      // The other way round: what is sent now has to be what was promised then.
      ...narrower(now[name].output, tool.output, `${name} gives`),
    ]
  })
}
