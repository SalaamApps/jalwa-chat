import { describe, expect, it } from 'vitest'

import { pushDataOf } from '../src/notifications/pushData.ts'

const ids = { userId: 'mo', roomId: 'football', messageId: 'm1' }

describe('pushDataOf', () => {
  it('should read a notification the app showed itself', () => {
    expect(pushDataOf(ids)).toEqual(ids)
  })

  it('should read the APNs payload of a push on iPhone', () => {
    expect(pushDataOf({ type: 'push', payload: { aps: { alert: 'Hi' }, ...ids } })).toEqual(ids)
  })

  it('should read an FCM data message on Android', () => {
    const data = { ...ids, important: 'false' }

    expect(pushDataOf({ type: 'push', remoteMessage: { data } })).toEqual(ids)
    expect(pushDataOf({ data })).toEqual(ids)
  })

  it('should read the kind and receipt, which fetch the text, only together', () => {
    const signed = { kind: 'message', receipt: 'signed' }

    expect(pushDataOf({ payload: { ...ids, ...signed } })).toEqual({ ...ids, ...signed })
    expect(pushDataOf({ ...ids, receipt: 'signed' })).toEqual(ids)
  })

  it('should find nothing in a push that isn’t Jalwa’s', () => {
    expect([pushDataOf(null), pushDataOf({ aps: {} }), pushDataOf({ userId: 'mo' })]).toEqual([null, null, null])
  })
})
