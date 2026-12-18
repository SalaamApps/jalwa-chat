import { describe, expect, it } from 'vitest'

import activityWordsOf, { type ActivityEvent } from '../src/activityWordsOf.ts'

const eventOf = (change: Partial<ActivityEvent>): ActivityEvent => ({
  id: '1',
  action: 'member.suspend',
  subject_type: 'user',
  subject_id: 's',
  actor_user_id: 'a',
  actor_name: 'Ali Hassan',
  subject_name: 'Sam Carter',
  created_at: '2026-12-14T09:00:00Z',
  ...change,
})

describe('activityWordsOf', () => {
  it('should say who did what to whom', () => {
    expect(activityWordsOf(eventOf({}))).toBe('Ali Hassan suspended Sam Carter')
    expect(activityWordsOf(eventOf({ action: 'organisation.add_owner' }))).toBe('Ali Hassan made Sam Carter an owner')
    expect(activityWordsOf(eventOf({ action: 'room.remove_member' }))).toBe('Ali Hassan took Sam Carter out of a room')
  })

  it('should call what Jalwa did itself by its name', () => {
    expect(activityWordsOf(eventOf({ action: 'member.guest_ended', actor_user_id: null, actor_name: null }))).toBe(
      'Jalwa ended the guest time of Sam Carter',
    )
  })

  it('should name a subject that is gone by its kind', () => {
    expect(activityWordsOf(eventOf({ action: 'room.delete', subject_type: 'room', subject_name: null }))).toBe(
      'Ali Hassan deleted the room a deleted room',
    )
    expect(activityWordsOf(eventOf({ subject_type: 'widget', subject_name: null }))).toBe(
      'Ali Hassan suspended something',
    )
  })

  it('should spell out an action it has no words for, rather than hide it', () => {
    expect(activityWordsOf(eventOf({ action: 'room.set_colour' }))).toBe('Ali Hassan did room set colour')
  })
})
