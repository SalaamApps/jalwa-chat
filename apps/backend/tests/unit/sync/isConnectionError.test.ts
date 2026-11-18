import { describe, expect, it } from 'vitest'

import isConnectionError from '../../../src/sync/isConnectionError.ts'

describe('isConnectionError', () => {
  it.each([
    ['a Postgres connection failure', { code: '08006' }],
    ['a Postgres server shutting down', { code: '57P01' }],
    ['a refused connection', { code: 'ECONNREFUSED' }],
    ['a reset connection', { code: 'ECONNRESET' }],
    ['a storage server error', { $metadata: { httpStatusCode: 503 } }],
    ['a timeout', { name: 'TimeoutError' }],
    ['Postgres refusing more connections', { code: '53300' }],
    ['a connection dropped mid-query', new Error('Connection terminated unexpectedly')],
    ['no pool connection free in time', new Error('timeout exceeded when trying to connect')],
  ])('should count %s as not reaching a service', (_name, error) => {
    expect(isConnectionError(error)).toBe(true)
  })

  it.each([
    ['a unique violation', { code: '23505' }],
    ['a storage not found', { $metadata: { httpStatusCode: 404 } }],
    ['a plain error', new Error('bug')],
    ['nothing', null],
  ])('should not count %s', (_name, error) => {
    expect(isConnectionError(error)).toBe(false)
  })
})
