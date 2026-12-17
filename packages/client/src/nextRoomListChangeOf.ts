import { isMutedAt } from './mutes.ts'
import { dueSoonFrom } from './taskDueSoon.ts'

type Room = { muted_until: string | null; waiting_tasks: number; waiting_task_due_at: string | null }

/**
 * When the room list next looks different with no change to its rows: a mute runs out, so grey counts turn back to the
 * accent, or a task's flag turns red two hours before it's due. Null when nothing will.
 */
const nextRoomListChangeOf = (rooms: Room[], now: Date): Date | null => {
  const times = rooms.flatMap((room) => {
    const dueSoon = dueSoonFrom(room.waiting_tasks > 0 ? room.waiting_task_due_at : null)
    return [
      ...(isMutedAt(room, now) ? [new Date(room.muted_until ?? '')] : []),
      ...(dueSoon && dueSoon > now ? [dueSoon] : []),
    ]
  })
  return times.length > 0 ? new Date(Math.min(...times.map((time) => time.getTime()))) : null
}

export default nextRoomListChangeOf
