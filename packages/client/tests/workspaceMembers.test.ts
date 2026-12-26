import { LabelSelection } from '@jalwa/shared/labels'
import { describe, expect, it } from 'vitest'

import {
  bulkChangeWordsOf,
  canBeOwner,
  canBeRemoved,
  canBeSuspended,
  canRunWorkspace,
  healthWordsOf,
  labelChangeWordsOf,
  memberNameOf,
  mainAccountsOf,
  nextLabelIdsOf,
  peopleOf,
  roleChipsOf,
  roleWordsOf,
  type WorkspaceMember,
} from '../src/workspaceMembers.ts'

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
  workspace_ids: ['north'],
  health: { status: 'ok', lastSeenAt: null, firstSyncMs: null, databaseBytes: null },
  ...changes,
})

const ADMIN = { role: 'admin', role_id: 'r-admin', role_name: 'Admin' }
const tara = memberOf('tara', 'Tara Thompson', { ...ADMIN, title: 'Head of Science', label_ids: ['staff'] })
const mo = memberOf('mo', 'Mo Rahman', { label_ids: ['year7'], role_id: 'r-member', role_name: 'Standard user' })
const gina = memberOf('gina', 'Gina Garcia', { expires_at: '2026-12-31T00:00:00Z' })
const sid = memberOf('sid', 'Sid Shah', { status: 'suspended' })
const olivia = memberOf('olivia', 'Olivia Owen', { ...ADMIN, organisation_role: 'owner' })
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

  it('should narrow to a role, guests, suspended people or a label', () => {
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'role:r-admin' }))).toEqual(['Olivia Owen', 'Tara Thompson'])
    // A backend from before roles were rows gives only the role's name
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'role:member' }))).toEqual(['Ali Khan', 'Gina Garcia'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'guests' }))).toEqual(['Gina Garcia'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'suspended' }))).toEqual(['Sid Shah'])
    expect(namesOf(peopleOf(everyone, { query: '', filter: 'label:year7' }))).toEqual(['Mo Rahman'])
  })

  it('should offer a chip for each role someone has, by name', () => {
    expect(
      roleChipsOf([tara, mo, olivia, memberOf('hana', 'Hana', { role_id: 'r-manager', role_name: 'Manager' })]),
    ).toEqual([
      { filter: 'role:r-admin', label: 'Admin' },
      { filter: 'role:r-manager', label: 'Manager' },
      { filter: 'role:r-member', label: 'Standard user' },
    ])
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

  it('should say the name of their role, such as Manager, when the backend gives it', () => {
    expect(roleWordsOf(memberOf('hana', 'Hana', { role_name: 'Manager', role_actions: ['member.list'] }))).toBe(
      'Manager',
    )
  })
})

describe('healthWordsOf', () => {
  it('should say why someone may miss messages, and nothing when they get them', () => {
    expect(healthWordsOf(mo)).toBeNull()
    expect(
      healthWordsOf(
        memberOf('x', 'X', {
          health: { status: 'notifications_off', lastSeenAt: null, firstSyncMs: null, databaseBytes: null },
        }),
      ),
    ).toBe('Notifications off')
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

describe('nextLabelIdsOf', () => {
  const inUse = {
    labels: [
      { id: 'teacher', group_id: 'role' },
      { id: 'pupil', group_id: 'role' },
      { id: 'follow-up', group_id: null },
      { id: 'chess', group_id: 'clubs' },
    ],
    groups: [
      { id: 'role', selection: LabelSelection.one },
      { id: 'clubs', selection: LabelSelection.many },
    ],
  }

  it('should give and take off a label, leaving archived ones out as the backend refuses them', () => {
    expect(nextLabelIdsOf(['archived', 'chess'], { labelId: 'follow-up', isOn: true }, inUse)).toEqual([
      'chess',
      'follow-up',
    ])
    expect(nextLabelIdsOf(['archived', 'chess'], { labelId: 'chess', isOn: false }, inUse)).toEqual([])
  })

  it('should replace the label they had from a group that takes one', () => {
    expect(nextLabelIdsOf(['pupil', 'chess'], { labelId: 'teacher', isOn: true }, inUse)).toEqual(['chess', 'teacher'])
  })

  it('should not give a label twice when it is given again', () => {
    expect(nextLabelIdsOf(['chess'], { labelId: 'chess', isOn: true }, inUse)).toEqual(['chess'])
  })
})

describe('canBeSuspended and canBeRemoved', () => {
  it('should refuse owners, as the backend does', () => {
    expect([canBeSuspended(olivia), canBeSuspended(mo)]).toEqual([false, true])
    expect([canBeRemoved({ ...olivia, via_ownership: true }), canBeRemoved(mo)]).toEqual([false, true])
  })
})

describe('canRunWorkspace and canBeOwner', () => {
  it('should refuse linked and suspended people, and managed accounts as owners, as the backend does', () => {
    const people = [mo, { ...mo, managed: true }, { ...mo, linked_to_user_id: 'priya' }, { ...mo, status: 'suspended' }]
    expect(people.map(canRunWorkspace)).toEqual([true, true, false, false])
    expect(people.map(canBeOwner)).toEqual([true, false, false, false])
  })
})

describe('mainAccountsOf', () => {
  it('should offer anyone not linked or suspended, managed accounts too, and the current one', () => {
    const maya = memberOf('maya', 'Maya Khan', { managed: true, linked_to_user_id: 'sid' })
    const linkedParent = memberOf('lp', 'Linked Parent', { linked_to_user_id: 'tara' })

    expect(namesOf(mainAccountsOf([...everyone, maya, linkedParent], maya))).toEqual([
      'Tara Thompson',
      'Mo Rahman',
      'Gina Garcia',
      'Sid Shah',
      'Olivia Owen',
      'Ali Khan',
    ])
  })
})

describe('bulkChangeWordsOf', () => {
  it('should count the people whose rooms change, not the rooms', () => {
    expect(
      bulkChangeWordsOf([
        { joins: 3, leaves: 0 },
        { joins: 1, leaves: 0 },
      ]),
    ).toBe('Adds 2 people to rooms')
    expect(bulkChangeWordsOf([{ joins: 0, leaves: 2 }])).toBe('Takes 1 person out of rooms')
    expect(
      bulkChangeWordsOf([
        { joins: 1, leaves: 1 },
        { joins: 0, leaves: 0 },
      ]),
    ).toBe('Adds 1 person to rooms and takes 1 person out of rooms')
  })

  it('should say when nobody’s rooms change, as when they have the label already', () => {
    expect(bulkChangeWordsOf([{ joins: 0, leaves: 0 }])).toBe('Doesn’t change anyone’s rooms')
  })
})

describe('memberNameOf', () => {
  it('should call someone without a name yet by how they sign in, and only a deleted account deleted', () => {
    const nameless = { name: null, email: null, username: null }
    expect(memberNameOf(memberOf('1', 'Ann'))).toBe('Ann')
    expect(memberNameOf(memberOf('2', '', { ...nameless, email: 'ann@example.com' }))).toBe('ann@example.com')
    expect(memberNameOf(memberOf('3', '', { ...nameless, username: 'ann' }))).toBe('@ann')
    expect(memberNameOf(memberOf('4', '', nameless))).toBe('Deleted user')
  })
})
