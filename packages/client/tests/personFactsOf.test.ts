import { RoomRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import personFactsOf from '../src/personFactsOf.ts'

describe('personFactsOf', () => {
  const member = {
    room_id: 'room',
    user_id: 'tara',
    name: 'Tara Thompson',
    title: 'Science teacher',
    role: RoomRole.member,
    runs_workspace: 0,
    label_ids: '[]',
    has_signed_in: 1,
    joined_at: '2026-12-03T09:00:00.000Z',
  }

  it('should say when a member joined and nothing more', () => {
    expect(personFactsOf(member)).toEqual(['In the room since 3 December 2026'])
  })

  it('should name their roles and that they never signed in', () => {
    expect(personFactsOf({ ...member, role: RoomRole.admin, runs_workspace: 1, has_signed_in: 0 })).toEqual([
      'Runs the workspace',
      'Room admin',
      'In the room since 3 December 2026',
      'Never signed in',
    ])
  })

  it('should say someone who left is not in the room', () => {
    expect(personFactsOf(undefined)).toEqual(['Not in the room now'])
  })
})
