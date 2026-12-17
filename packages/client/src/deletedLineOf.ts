/** What a deleted message's line says, naming who deleted it when that wasn't its author, such as an admin. */
const deletedLineOf = (
  message: { author_user_id: string; deleted_by_user_id: string | null },
  { userId, nameOf }: { userId: string; nameOf: (userId: string) => string },
): string => {
  const deleterId = message.deleted_by_user_id
  if (!deleterId || deleterId === message.author_user_id) return 'This message was deleted'
  return `This message was deleted by ${deleterId === userId ? 'you' : nameOf(deleterId)}`
}

export default deletedLineOf
