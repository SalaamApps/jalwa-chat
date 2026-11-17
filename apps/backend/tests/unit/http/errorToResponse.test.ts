import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import NotFoundError from '../../../src/errors/NotFoundError.ts'
import TooManyRequestsError from '../../../src/errors/TooManyRequestsError.ts'
import UnauthenticatedError from '../../../src/errors/UnauthenticatedError.ts'
import errorToResponse from '../../../src/http/errorToResponse.ts'
import parseJson from '../../../src/http/parseJson.ts'

const createTestApp = (error: () => never) => {
  const app = new Hono()
  app.onError(errorToResponse)
  app.get('/', () => error())
  app.post('/parse', async (c) => c.json(await parseJson(c, z.object({ name: z.string().min(1) }))))
  return app
}

describe('errorToResponse', () => {
  it('should answer a named exception with its status, code and message', async () => {
    const app = createTestApp(() => {
      throw new NotFoundError('room')
    })

    const response = await app.request('/')

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: { code: 'not_found', message: 'The room does not exist.' } })
  })

  it('should answer an unauthenticated request with 401', async () => {
    const app = createTestApp(() => {
      throw new UnauthenticatedError()
    })

    expect((await app.request('/')).status).toBe(401)
  })

  it('should tell the client when to retry after too many requests', async () => {
    const app = createTestApp(() => {
      throw new TooManyRequestsError(30)
    })

    const response = await app.request('/')

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('30')
  })

  it('should hide the details of an unexpected error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = createTestApp(() => {
      throw new Error('connection string with a password')
    })

    const response = await app.request('/')

    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain('password')
  })

  it('should list each invalid field when the body fails its schema', async () => {
    const app = createTestApp(() => {
      throw new Error('unused')
    })

    const response = await app.request('/parse', { method: 'POST', body: JSON.stringify({ name: '' }) })

    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({ error: { code: 'validation_failed', issues: [{ path: 'name' }] } })
  })

  it('should reject a body that is not JSON', async () => {
    const app = createTestApp(() => {
      throw new Error('unused')
    })

    const response = await app.request('/parse', { method: 'POST', body: 'not json' })

    expect(response.status).toBe(422)
  })
})
