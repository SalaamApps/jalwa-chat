import { describe, expect, it } from 'vitest'

import startStepOf from '../src/start/startStepOf.ts'

describe('startStepOf', () => {
  const named = { loading: false, name: 'Mo Rahman', isManaged: false, workspaceCount: 1 }

  it('should wait while the rows are still being read, so no screen flashes', () => {
    expect(startStepOf({ ...named, name: null, loading: true })).toBe('loading')
  })

  it('should ask for a name before anything else', () => {
    expect(startStepOf({ ...named, name: null, workspaceCount: 0 })).toBe('name')
    expect(startStepOf({ ...named, name: '' })).toBe('name')
  })

  it('should never ask a managed account, whose organisation sets its name', () => {
    expect(startStepOf({ ...named, name: null, isManaged: true })).toBe('app')
  })

  it('should show the invites while someone is in no workspace', () => {
    expect(startStepOf({ ...named, workspaceCount: 0 })).toBe('start')
  })

  it('should open the app for someone named and in a workspace', () => {
    expect(startStepOf(named)).toBe('app')
  })
})
