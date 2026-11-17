import type { Context } from 'hono'
import { z } from 'zod'

import NotFoundError from '../errors/NotFoundError.ts'

/**
 * Reads an id from the path. An id that is not a UUID cannot name anything, so it is answered like one that does not
 * exist.
 */
const parseIdParam = (c: Context, name: string, thing: string): string => {
  const result = z.uuid().safeParse(c.req.param(name))
  if (!result.success) throw new NotFoundError(thing)
  return result.data
}

export default parseIdParam
