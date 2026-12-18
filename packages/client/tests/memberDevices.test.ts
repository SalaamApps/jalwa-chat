import { DevicePlatform, DeviceProblemKind } from '@jalwa/shared/devices'
import { describe, expect, it } from 'vitest'

import { type MemberDevice, statusChecklistOf } from '../src/memberDevices.ts'

const NOW = Date.parse('2026-12-17T12:00:00Z')
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const deviceOf = (overrides: Partial<MemberDevice> = {}): MemberDevice => ({
  id: 'device',
  platform: DevicePlatform.ios,
  app_version: '1.4.0',
  notifications_allowed: true,
  has_push_token: true,
  created_at: new Date(NOW - 30 * DAY_MS).toISOString(),
  last_seen_at: new Date(NOW - 60 * 60 * 1000).toISOString(),
  problems: [],
  ...overrides,
})

const tonesOf = (devices: MemberDevice[], newestVersions = { ios: '1.4.0' }) =>
  Object.fromEntries(
    statusChecklistOf({ devices, newestVersions }, { hasEmail: true, now: NOW }).map((check) => [
      check.label,
      check.tone,
    ]),
  )

describe('statusChecklistOf', () => {
  it('should give one red check to someone with no app', () => {
    expect(tonesOf([])).toEqual({ 'Has the app': 'bad', 'Email added': 'good' })
  })

  it('should be all green for someone on the newest version seen today with notifications on', () => {
    expect(tonesOf([deviceOf()])).toEqual({
      'Has the app': 'good',
      'Notifications on': 'good',
      'Seen lately': 'good',
      'App up to date': 'good',
      'No problems in the app': 'good',
      'Email added': 'good',
    })
  })

  it('should go from green to orange after 10 hours and to red after 36', () => {
    const seen = (hours: number) => tonesOf([deviceOf({ last_seen_at: new Date(NOW - hours * HOUR_MS).toISOString() })])
    expect(seen(10)['Seen lately']).toBe('good')
    expect(seen(11)['Seen lately']).toBe('warning')
    expect(seen(36)['Seen lately']).toBe('warning')
    expect(seen(37)['Seen lately']).toBe('bad')
  })

  it('should put the most serious problem first, and ask for an email address', () => {
    const checks = statusChecklistOf(
      { devices: [deviceOf({ app_version: '1.3.0', notifications_allowed: false })], newestVersions: { ios: '1.4.0' } },
      { hasEmail: false, now: NOW },
    )
    expect(checks.map((check) => check.label)).toEqual([
      'Notifications on',
      'App up to date',
      'Email added',
      'Has the app',
      'Seen lately',
      'No problems in the app',
    ])
  })

  it('should take the most recently seen phone', () => {
    const old = deviceOf({ id: 'old', last_seen_at: new Date(NOW - 30 * DAY_MS).toISOString() })
    expect(tonesOf([old, deviceOf()])['Seen lately']).toBe('good')
  })

  it('should be red for notifications only when no phone can be sent one', () => {
    expect(tonesOf([deviceOf({ notifications_allowed: false })])['Notifications on']).toBe('bad')
    expect(tonesOf([deviceOf({ has_push_token: false })])['Notifications on']).toBe('bad')
    expect(tonesOf([deviceOf({ notifications_allowed: false }), deviceOf()])['Notifications on']).toBe('good')
  })

  it('should be orange when a phone is behind the newest version of its own platform', () => {
    expect(tonesOf([deviceOf({ app_version: '1.3.9' })])['App up to date']).toBe('warning')
    const android = deviceOf({ platform: DevicePlatform.android, app_version: '1.2.0' })
    expect(tonesOf([android], { ios: '1.4.0' })['App up to date']).toBe('good')
  })

  it('should be orange when a phone reported problems this week, naming each kind once', () => {
    const problemOf = (kind: DeviceProblemKind) => ({
      kind,
      message: 'Error',
      app_version: '1.4.0',
      occurred_at: new Date(NOW - HOUR_MS).toISOString(),
    })
    const devices = [
      deviceOf({ problems: [problemOf(DeviceProblemKind.sync), problemOf(DeviceProblemKind.sync)] }),
      deviceOf({ id: 'other', problems: [problemOf(DeviceProblemKind.crash)] }),
    ]

    const check = statusChecklistOf({ devices, newestVersions: { ios: '1.4.0' } }, { hasEmail: true, now: NOW }).find(
      ({ label }) => label === 'No problems in the app',
    )

    expect(check).toEqual({
      label: 'No problems in the app',
      tone: 'warning',
      detail: '3 problems this week: Couldn’t sync, The app closed after an error',
    })
  })
})
