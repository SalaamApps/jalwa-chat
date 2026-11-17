import { v5 as uuidv5 } from 'uuid'

// Fixed for ever. Changing it would change every keyed id, so two devices would no longer agree on one.
const JALWA_ID_NAMESPACE = '6f1d2b9e-6c3a-4f5e-9a51-3b2a7c8d4e10'

/**
 * The id of a row that is one per person per thing, such as a reaction or a read cursor, made from its key. Two
 * devices that write the same row offline make the same id, so the second write is an update rather than a clash.
 * The backend makes the id again and refuses a row whose id does not match.
 *
 * @example
 * makeKeyedId('message_reaction', messageId, userId)
 */
const makeKeyedId = (table: string, ...keyParts: string[]): string =>
  uuidv5([table, ...keyParts].join(':'), JALWA_ID_NAMESPACE)

export default makeKeyedId
