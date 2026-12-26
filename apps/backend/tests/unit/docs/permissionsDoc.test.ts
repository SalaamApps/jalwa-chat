import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { ACTION_TARGETS, type Action } from '@jalwa/shared/permissions/actions'
import {
  BUILT_IN_ROLE_ACTIONS,
  ORGANISATION_ROLE_ACTIONS,
  ROOM_ROLE_ACTIONS,
} from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, OrganisationRole, RoomRole } from '@jalwa/shared/roles'

const DOC_PATH = new URL('../../../../../docs/architecture/permissions.md', import.meta.url)

// Each column the doc's tables may have, and the role table it stands for
const ACTIONS_BY_COLUMN: Record<string, readonly Action[]> = {
  Owner: ORGANISATION_ROLE_ACTIONS[OrganisationRole.owner],
  'Organisation member': ORGANISATION_ROLE_ACTIONS[OrganisationRole.member],
  Admin: BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin],
  Manager: BUILT_IN_ROLE_ACTIONS[BuiltInRole.manager],
  'Standard user': BUILT_IN_ROLE_ACTIONS[BuiltInRole.member],
  'Room admin': ROOM_ROLE_ACTIONS[RoomRole.admin],
  'Room member': ROOM_ROLE_ACTIONS[RoomRole.member],
}

const splitRow = (line: string) =>
  line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim())

// Reads every action row of the doc's tables as the columns it ticks and the role columns its table has
const readMatrix = () => {
  const rows = new Map<string, { ticked: Set<string>; columns: string[] }>()
  let header: string[] = []
  for (const line of readFileSync(DOC_PATH, 'utf8').split('\n')) {
    if (!line.startsWith('|')) continue
    const cells = splitRow(line)
    if (cells[0] === 'Action') {
      header = cells
      continue
    }
    const action = /^`([a-z_.]+)`$/.exec(cells[0] ?? '')?.[1]
    if (!action) continue

    const columns = header.filter((column) => column in ACTIONS_BY_COLUMN)
    rows.set(action, {
      columns,
      ticked: new Set(columns.filter((column) => cells[header.indexOf(column)] === '✓')),
    })
  }
  return rows
}

describe('the permissions doc', () => {
  const matrix = readMatrix()

  it('should have a row for every action and no other', () => {
    expect([...matrix.keys()].toSorted()).toEqual(Object.keys(ACTION_TARGETS).toSorted())
  })

  it.each(Object.keys(ACTION_TARGETS) as Action[])('should tick exactly the roles that allow %s', (action) => {
    const row = matrix.get(action)
    const allowing = Object.keys(ACTIONS_BY_COLUMN).filter((column) => ACTIONS_BY_COLUMN[column]?.includes(action))

    expect(row?.ticked).toEqual(new Set(allowing.filter((column) => row?.columns.includes(column))))
    // A role that allows it has a column in the action's table, so the doc never leaves it out
    expect(allowing.filter((column) => !row?.columns.includes(column))).toEqual([])
  })
})
