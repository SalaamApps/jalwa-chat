import { describe, expect, it } from 'vitest'

import startStepOf from '../src/start/startStepOf.ts'

describe('startStepOf', () => {
  const named = { loading: false, name: 'Mo Rahman', isManaged: false, hasSeenSafety: undefined, workspaceCount: 1 }

  it('should wait while the rows are still being read, so no screen flashes', () => {
    expect(startStepOf({ ...named, name: null, loading: true })).toBe('loading')
  })

  it('should ask for a name before anything else', () => {
    expect(startStepOf({ ...named, name: null, workspaceCount: 0 })).toBe('name')
    expect(startStepOf({ ...named, name: '' })).toBe('name')
  })

  it('should never ask a managed account, whose organisation sets its name', () => {
    expect(startStepOf({ ...named, name: null, isManaged: true, hasSeenSafety: true })).toBe('app')
  })

  it('should remind a managed account how to stay safe once, before it can send anything', () => {
    expect(startStepOf({ ...named, isManaged: true, hasSeenSafety: false })).toBe('safety')
    expect(startStepOf({ ...named, isManaged: true, hasSeenSafety: false, workspaceCount: 0 })).toBe('safety')
    expect(startStepOf({ ...named, isManaged: true, hasSeenSafety: true })).toBe('app')
  })

  it('should wait to know whether a managed account has seen the reminder, so the app never flashes past it', () => {
    expect(startStepOf({ ...named, isManaged: true })).toBe('loading')
  })

  it('should never remind an account with an email address', () => {
    expect(startStepOf({ ...named, hasSeenSafety: false })).toBe('app')
  })

  it('should show the invites while someone is in no workspace', () => {
    expect(startStepOf({ ...named, workspaceCount: 0 })).toBe('start')
  })

  it('should open the app for someone named and in a workspace', () => {
    expect(startStepOf(named)).toBe('app')
  })
})
