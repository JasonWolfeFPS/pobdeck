import { z } from 'zod'
import { commands } from './commands/index.js'

type Json = Record<string, unknown>

/**
 * Agents keep the list of tools they read, and some check each result against it. So results are
 * described without saying that nothing else can be in them, or listing every choice: otherwise a
 * later version of the deck could not add either without breaking those agents.
 */
export function loosen(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(loosen)
  if (typeof schema !== 'object' || schema === null) return schema
  const { additionalProperties, enum: choices, ...rest } = schema as Json
  const kept = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, loosen(value)]))
  if (choices !== undefined && !Array.isArray(choices)) kept.enum = loosen(choices)
  if (additionalProperties !== undefined && additionalProperties !== false) {
    kept.additionalProperties = loosen(additionalProperties)
  }
  return kept
}

/** The same schema, described to agents more loosely. What the deck sends is still checked fully. */
export function forResults<Schema extends z.ZodObject>(schema: Schema) {
  const standard = schema['~standard']
  const { input, output } = standard.jsonSchema
  const describe =
    (make: typeof output): typeof output =>
    (options) =>
      loosen(make(options)) as Json
  return {
    '~standard': {
      ...standard,
      jsonSchema: { input: describe(input), output: describe(output) },
    },
  }
}

/** What every tool takes and gives, to compare with those of the last release. */
export const toolSchemas = () =>
  Object.fromEntries(
    commands
      .filter(({ access }) => access !== 'page')
      .map(({ name, input, output }) => [
        name,
        { input: z.toJSONSchema(input, { io: 'input' }), output: loosen(z.toJSONSchema(output)) },
      ]),
  )
