type Member = { user_id: string }

type AcknowledgementsOf = {
  members: Member[]
  authorUserId: string | null
  acknowledgedUserIds: string[]
  userId: string
}

/**
 * The card under an @important message: whether the person has acknowledged it, and for its sender how many of the
 * room's other members have, out of how many.
 */
const acknowledgementsOf = ({ members, authorUserId, acknowledgedUserIds, userId }: AcknowledgementsOf) => {
  const acknowledgedIds = new Set(acknowledgedUserIds)
  const others = members.filter((member) => member.user_id !== authorUserId)
  return {
    isAcknowledged: acknowledgedIds.has(userId),
    count: others.filter((member) => acknowledgedIds.has(member.user_id)).length,
    total: others.length,
  }
}

export default acknowledgementsOf
