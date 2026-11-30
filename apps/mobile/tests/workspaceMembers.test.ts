import { describe, expect, it } from 'vitest'

import {
  healthWordsOf,
  labelChangeWordsOf,
  peopleOf,
  roleWordsOf,
  type WorkspaceMember,
} from '../src/manage/workspaceMembers.ts'

const memberOf = (id: string, name: string, changes: Partial<WorkspaceMember> = {}): WorkspaceMember => ({
  id,
  name,
  preferred_name: null,
  title: null,
  email: `${id}@school.test`,
  role: 'member',
  via_ownership: false,
  linked_to_user_id: null,
  expires_at: null,
  organisation_role: 'member',
  managed: false,
  username: null,
  status: 'active',
  label_ids: [],
  health: { status: 'ok', lastSeenAt: null },
  ...changes,
})

const tara = memberOf('tara', 'Tara Thompson', { role: 'admin', title: 'Head of Science', label_ids: ['staff'] })
const mo = memberOf('mo', 'Mo Rahman', { label_ids: ['year7'] })
const gina = memberOf('gina', 'Gina Garcia', { expires_at: '2026-12-31T00:00:00Z' })
const sid = memberOf('sid', 'Sid Shah', { status: 'suspended' })
const olivia = memberOf('olivia', 'Olivia Owen', { organisation_role: 'owner' })
const ali = memberOf('ali', 'Ali Khan', { managed: true, username: 'ali.khan', email: null })
const everyone = [tara, mo, gina, sid, olivia, ali]

const namesOf = (members: WorkspaceMember[]) => members.map((member) => member.name)

describe('peopleOf', () => {
  it('should list everyone but suspended people, by name', () => {
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'everyone' }))).toEqual([
      'Ali Khan',
      'Gina Garcia',
      'Mo Rahman',
      'Olivia Owen',
      'Tara Thompson',
    ])
  })

  it('should narrow to admins and owners, guests, suspended people or a label', () => {
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'admins' }))).toEqual(['Olivia Owen', 'Tara Thompson'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'guests' }))).toEqual(['Gina Garcia'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'suspended' }))).toEqual(['Sid Shah'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'label:year7' }))).toEqual(['Mo Rahman'])
  })

  it('should find every word of the search in a name, title, email or username', () => {
    expect(namesOf(peopleOf(everyone, { query: 'science tara', filter: 'everyone' }))).toEqual(['Tara Thompson'])
    expect(namesOf(peopleOf(everyone, { query: 'ALI.K', filter: 'everyone' }))).toEqual(['Ali Khan'])
    expect(peopleOf(everyone, { query: 'sid', filter: 'everyone' })).toEqual([])
  })
})

describe('roleWordsOf', () => {
  it('should say their role and what an admin should know', () => {
    expect(roleWordsOf(olivia)).toBe('Owner')
    expect(roleWordsOf(tara)).toBe('Admin')
    expect(roleWordsOf(ali)).toBe('Member · managed account')
    expect(roleWordsOf(gina)).toBe('Member · guest')
    expect(roleWordsOf(sid)).toBe('Member · suspended')
  })
})

describe('healthWordsOf', () => {
  it('should say why someone may miss messages, and nothing when they get them', () => {
    expect(healthWordsOf(mo)).toBeNull()
    expect(healthWordsOf(memberOf('x', 'X', { health: { status: 'notifications_off', lastSeenAt: null } }))).toBe(
      'Notifications off',
    )
  })
})

describe('labelChangeWordsOf', () => {
  it('should say how many rooms a change of labels adds and takes away', () => {
    expect(labelChangeWordsOf('Jane', { joins: 12, leaves: 0 })).toBe('Adds Jane to 12 rooms')
    expect(labelChangeWordsOf('Jane', { joins: 0, leaves: 1 })).toBe('Takes Jane out of 1 room')
    expect(labelChangeWordsOf('Jane', { joins: 1, leaves: 2 })).toBe(
      'Adds Jane to 1 room and takes them out of 2 rooms',
    )
    expect(labelChangeWordsOf('Jane', { joins: 0, leaves: 0 })).toBe('Doesn’t change Jane’s rooms')
  })
})
