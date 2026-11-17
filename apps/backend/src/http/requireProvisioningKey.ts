import { timingSafeEqual } from 'node:crypto'

import { createMiddleware } from 'hono/factory'

import UnauthenticatedError from '../errors/UnauthenticatedError.ts'
import type { AppEnv } from './app.ts'

const BEARER_PREFIX = 'Bearer '

const keysMatch = (given: string, expected: string): boolean => {
  const givenBuffer = Buffer.from(given)
  const expectedBuffer = Buffer.from(expected)
  return givenBuffer.length === expectedBuffer.length && timingSafeEqual(givenBuffer, expectedBuffer)
}

// Accepts the provisioning key and nothing else, not even a signed-in owner's session
const requireProvisioningKey = (expectedKey: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const header = c.req.header('Authorization') ?? ''
    if (!header.startsWith(BEARER_PREFIX) || !keysMatch(header.slice(BEARER_PREFIX.length), expectedKey)) {
      throw new UnauthenticatedError()
    }
    await next()
  })

export default requireProvisioningKey
