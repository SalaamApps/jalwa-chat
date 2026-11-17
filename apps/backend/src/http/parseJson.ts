import type { Context } from 'hono'
import type { z } from 'zod'

import ValidationError from '../errors/ValidationError.ts'

/**
 * Reads the request body and checks it against a schema. Throws a ValidationError naming each field that failed.
 */
const parseJson = async <Schema extends z.ZodType>(c: Context, schema: Schema): Promise<z.infer<Schema>> => {
  const body: unknown = await c.req.json().catch(() => undefined)
  const result = schema.safeParse(body)
  if (result.success) return result.data

  throw new ValidationError(
    result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  )
}

export default parseJson
