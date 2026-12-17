import { RoomRole } from '@jalwa/shared/roles'

import { formatDay } from './dateTime.ts'
import type { RoomMemberRow } from './queries/selectRoomMembers.ts'

const ROLE_WORDS = { [RoomRole.admin]: 'Room admin', [RoomRole.member]: null } satisfies Record<RoomRole, string | null>

/**
 * The lines under someone's name when their name or avatar is tapped in a room: their role, when they joined, and
 * whether they have ever signed in. Someone who left the room is no longer a member, so says only that.
 */
const personFactsOf = (member: RoomMemberRow | undefined): string[] => {
  if (!member) return ['Not in the room now']

  return [
    member.runs_workspace ? 'Runs the workspace' : null,
    ROLE_WORDS[member.role],
    member.joined_at ? `In the room since ${formatDay(new Date(member.joined_at))}` : null,
    member.has_signed_in ? null : 'Never signed in',
  ].filter((fact) => fact !== null)
}

export default personFactsOf
