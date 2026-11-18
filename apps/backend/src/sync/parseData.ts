import type { z } from 'zod'

import ValidationError from '../errors/ValidationError.ts'

// Checks a write's columns against its table's schema. A failure is refused as a rejected write, naming each column.
const parseData = <Schema extends z.ZodType>(schema: Schema, data: unknown): z.infer<Schema> => {
  const result = schema.safeParse(data ?? {})
  if (result.success) return result.data

  throw ValidationError.fromZodError(result.error)
}

export default parseData
