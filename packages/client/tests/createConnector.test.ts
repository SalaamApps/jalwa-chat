import { describe, expect, it } from 'vitest'

import createConnector, { SYNC_TOKEN_REUSE_MS } from '../src/createConnector.ts'

// A backend that numbers the tokens it hands out, and a clock the test moves
const setUp = ({ failFirst = false } = {}) => {
  let time = 0
  let tokensGiven = 0
  const request = <Result>() => {
    tokensGiven += 1
    if (failFirst && tokensGiven === 1) return Promise.reject(new Error('Offline'))
    return Promise.resolve({
      token: `token-${tokensGiven}`,
      expiresAt: '',
      powerSyncUrl: 'https://sync.example.com',
    } as Result)
  }
  const connector = createConnector(request, { now: () => time })
  return {
    connector,
    tokensGiven: () => tokensGiven,
    wait: (ms: number) => {
      time += ms
    },
  }
}

describe('createConnector', () => {
  it('should give the same token when connecting again soon after', async () => {
    const { connector, tokensGiven, wait } = setUp()

    const first = await connector.fetchCredentials()
    wait(SYNC_TOKEN_REUSE_MS - 1)
    const second = await connector.fetchCredentials()

    expect(second).toEqual(first)
    expect(tokensGiven()).toBe(1)
  })

  it('should share one request when asked twice before it answers, as while the database opens', async () => {
    const { connector, tokensGiven } = setUp()

    const [early, connecting] = await Promise.all([connector.fetchCredentials(), connector.fetchCredentials()])

    expect(connecting).toEqual(early)
    expect(tokensGiven()).toBe(1)
  })

  it('should fetch a new token once the old one is past reuse, as when PowerSync asks before it runs out', async () => {
    const { connector, wait } = setUp()

    await connector.fetchCredentials()
    wait(SYNC_TOKEN_REUSE_MS)

    expect(await connector.fetchCredentials()).toMatchObject({ token: 'token-2' })
  })

  it('should fetch a new token when the phone’s clock is set back, as the token’s age is then unknown', async () => {
    const { connector, wait } = setUp()

    await connector.fetchCredentials()
    wait(-60 * 60 * 1000)

    expect(await connector.fetchCredentials()).toMatchObject({ token: 'token-2' })
  })

  it('should ask again after a failed request rather than give its failure', async () => {
    const { connector } = setUp({ failFirst: true })

    await expect(connector.fetchCredentials()).rejects.toThrow('Offline')

    expect(await connector.fetchCredentials()).toMatchObject({ token: 'token-2' })
  })
})
