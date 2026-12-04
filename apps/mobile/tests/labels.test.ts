import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { describe, expect, it } from 'vitest'

import { changedOf, groupsForLabel, groupWordsOf, labelSectionsOf, labelWordsOf } from '../src/manage/labels.ts'

const group = (id: string, extra: Partial<LabelGroupRow> = {}): LabelGroupRow => ({
  id,
  name: id,
  organisation_id: 'org',
  workspace_id: 'north',
  applies_to: LabelAppliesTo.rooms,
  selection: LabelSelection.many,
  position: 0,
  archived_at: null,
  created_at: null,
  ...extra,
})
const label = (id: string, extra: Partial<LabelRow> = {}): LabelRow => ({
  id,
  name: id,
  organisation_id: 'org',
  workspace_id: 'north',
  group_id: null,
  applies_to: LabelAppliesTo.rooms,
  audience: LabelAudience.everyone,
  color: null,
  position: 0,
  archived_at: null,
  ...extra,
})

describe('labelSectionsOf', () => {
  it('should list groups, then labels in no group, then archived groups, without archived labels', () => {
    const sections = labelSectionsOf(
      [
        label('u12', { group_id: 'teams' }),
        label('u10', { group_id: 'teams', archived_at: '2026-01-01' }),
        label('old', { group_id: 'retired' }),
        label('coach', { applies_to: LabelAppliesTo.people }),
      ],
      [group('retired', { archived_at: '2026-01-01' }), group('teams'), group('empty')],
    )

    expect(sections.map((section) => [section.key, section.labels.map(({ id }) => id)])).toEqual([
      ['teams', ['u12']],
      ['empty', []],
      ['no-group-people', ['coach']],
      ['retired', ['old']],
    ])
  })
})

describe('groupsForLabel', () => {
  it('should offer only groups for the same thing in the same place, and the archived one it is in', () => {
    const groups = [
      group('teams'),
      group('roles', { applies_to: LabelAppliesTo.people }),
      group('everywhere', { workspace_id: null }),
      group('retired', { archived_at: '2026-01-01' }),
    ]
    const idsFor = (options: Parameters<typeof groupsForLabel>[1]) =>
      groupsForLabel(groups, options).map(({ id }) => id)

    expect(idsFor({ appliesTo: LabelAppliesTo.rooms, workspaceId: 'north', groupId: null })).toEqual(['teams'])
    expect(idsFor({ appliesTo: LabelAppliesTo.rooms, workspaceId: null, groupId: null })).toEqual(['everywhere'])
    expect(idsFor({ appliesTo: LabelAppliesTo.rooms, workspaceId: 'north', groupId: 'retired' })).toEqual([
      'teams',
      'retired',
    ])
  })
})

describe('labelWordsOf and groupWordsOf', () => {
  it('should say who sees a label and where it is used', () => {
    expect(labelWordsOf(label('coach'))).toBeUndefined()
    expect(labelWordsOf(label('coach', { audience: LabelAudience.admins, workspace_id: null }))).toBe(
      'Admins only · Every workspace',
    )
  })

  it('should say what a group is for', () => {
    expect(groupWordsOf(group('teams'))).toBe('For rooms, which have any number.')
    expect(
      groupWordsOf(
        group('roles', { applies_to: LabelAppliesTo.people, selection: LabelSelection.one, workspace_id: null }),
      ),
    ).toBe('For people, who have one at most. Used in every workspace.')
  })
})

describe('changedOf', () => {
  it('should keep only what changed, and a value set to null', () => {
    expect(changedOf<Record<string, unknown>>({ name: 'A', groupId: 'x' }, { name: 'B', groupId: null })).toEqual({
      name: 'B',
      groupId: null,
    })
    expect(changedOf({ name: 'A', color: null }, { name: 'A', color: null })).toEqual({})
  })
})
