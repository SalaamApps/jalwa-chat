import { RoomMemberSource } from '@jalwa/shared/rooms'

// The backend's source, which only grows, so one this app doesn't know yet is a plain string
export type MemberSource = { user_id: string; source: string; label_id: string | null; linked_user_id: string | null }

type Names = { labelNameOf: (labelId: string) => string; nameOf: (userId: string) => string }

const REASONS: Record<string, (source: MemberSource, names: Names) => string | null> = {
  [RoomMemberSource.label]: (source, { labelNameOf }) =>
    source.label_id ? `Came with the ${labelNameOf(source.label_id)} label` : null,
  [RoomMemberSource.direct]: () => 'Added',
  // Everyone in a whole-workspace room, and the workspace's owners
  [RoomMemberSource.workspace]: () => 'The whole workspace is in this room',
  [RoomMemberSource.linked]: (source, { nameOf }) =>
    source.linked_user_id ? `Looks after ${nameOf(source.linked_user_id)}` : null,
  [RoomMemberSource.posted]: () => 'Wrote here',
}

/**
 * Why someone is in a room, in words, for the admins who change who is in it: each way they came, as they may have
 * several. Coming with a label matters most, as they leave only when the label comes off the room.
 */
const whyHereOf = (sources: MemberSource[], userId: string, names: Names) => {
  const reasons = sources
    .filter((source) => source.user_id === userId)
    .map((source) => REASONS[source.source]?.(source, names) ?? null)
    .filter((reason): reason is string => reason !== null)
    .sort((a, b) => Number(b.startsWith('Came with')) - Number(a.startsWith('Came with')))
  return [...new Set(reasons)].join(' · ')
}

// The ways in that removing someone, or their leaving, undoes; any other keeps them in, as the backend refuses
const PERSONAL_SOURCES = new Set<string>([RoomMemberSource.direct, RoomMemberSource.posted])

/** Whether removing someone would take them out, rather than be refused for a label, the workspace or a link. */
export const isRemovableAlone = (sources: MemberSource[], userId: string) =>
  sources.every((source) => source.user_id !== userId || PERSONAL_SOURCES.has(source.source))

export default whyHereOf
