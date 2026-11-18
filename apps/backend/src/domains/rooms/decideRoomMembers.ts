import combineRoomRoles from '@jalwa/shared/permissions/combineRoomRoles'
import type { RoomRole } from '@jalwa/shared/roles'

type Source = {
  user_id: string
  role: RoomRole
}

type ExistingMember = {
  id: string
  user_id: string
  role: RoomRole
  runs_workspace: boolean
  name: string | null
  title: string | null
  label_ids: string[]
  left_at: Date | null
}

type Person = {
  userId: string
  eligible: boolean
  runsWorkspace: boolean
  name: string | null
  title: string | null
  labelIds: string[]
}

export type MemberChange =
  | {
      type: 'insert'
      userId: string
      role: RoomRole
      runsWorkspace: boolean
      name: string | null
      title: string | null
      labelIds: string[]
    }
  | {
      type: 'update'
      id: string
      role: RoomRole
      runsWorkspace: boolean
      name: string | null
      title: string | null
      labelIds: string[]
      rejoined: boolean
    }
  | { type: 'leave'; id: string }
  | { type: 'copy'; id: string; name: string | null; title: string | null; labelIds: string[] }

/**
 * Decides how a room's member rows should change, given why each person is in it. Pure, so the rules are tested
 * without a database.
 *
 * - A person is a member while they have at least one source and may still be in the workspace.
 * - Their room role is admin if any source makes them one.
 * - Someone who stops being a member keeps their row, marked as left, so their old messages keep a name. The name and
 *   labels on it are still kept in step.
 * - Someone who comes back gets their old row again.
 */
const decideRoomMembers = (
  sources: readonly Source[],
  existing: readonly ExistingMember[],
  people: readonly Person[],
): MemberChange[] => {
  const sourcesByUserId = Map.groupBy(sources, (source) => source.user_id)
  const existingByUserId = new Map(existing.map((member) => [member.user_id, member]))

  return people.flatMap((person): MemberChange[] => {
    const personSources = sourcesByUserId.get(person.userId) ?? []
    const current = existingByUserId.get(person.userId)
    const shouldBeMember = person.eligible && personSources.length > 0

    if (!shouldBeMember) {
      if (!current) return []
      if (!current.left_at) return [{ type: 'leave', id: current.id }]
      if (
        current.name !== person.name ||
        current.title !== person.title ||
        !isSameList(current.label_ids, person.labelIds)
      ) {
        return [{ type: 'copy', id: current.id, name: person.name, title: person.title, labelIds: person.labelIds }]
      }
      return []
    }

    const role = combineRoomRoles(personSources.map((source) => source.role))
    const desired = {
      role,
      runsWorkspace: person.runsWorkspace,
      name: person.name,
      title: person.title,
      labelIds: person.labelIds,
    }

    if (!current) return [{ type: 'insert', userId: person.userId, ...desired }]

    const rejoined = current.left_at !== null
    const differs =
      rejoined ||
      // Detects a changed value to write. It decides nothing about access.
      // eslint-disable-next-line no-restricted-syntax
      current.role !== role ||
      current.runs_workspace !== person.runsWorkspace ||
      current.name !== person.name ||
      current.title !== person.title ||
      !isSameList(current.label_ids, person.labelIds)
    return differs ? [{ type: 'update', id: current.id, ...desired, rejoined }] : []
  })
}

export default decideRoomMembers

const isSameList = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((value, index) => value === second[index])
