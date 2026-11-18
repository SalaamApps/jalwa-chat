import type { Actor } from './Actor.ts'

/**
 * Whether the actor can read a row in the given history period of a room they can read. Someone added from when they
 * joined reads only their periods, and nothing from before the room's first period. Everyone else who can read the
 * room reads all of it. Check `can(actor, 'room.read', target)` first: this only narrows it.
 */
const canReadPeriod = (actor: Actor, roomId: string, roomPeriodId: string | null): boolean => {
  const periodIds = actor.rooms.get(roomId)?.periodIds
  if (!periodIds) return true
  return roomPeriodId !== null && periodIds.has(roomPeriodId)
}

export default canReadPeriod
