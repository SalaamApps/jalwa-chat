import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import MessageDeletedError from '../../errors/MessageDeletedError.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'
import findReactableMessageOrFail from './findReactableMessageOrFail.ts'

/**
 * Whether the actor can read a message now: it is there, not deleted, and in a room, history period and thread they
 * can read.
 */
const canReadMessage = async (trx: Transaction<Database>, actor: Actor, messageId: string): Promise<boolean> => {
  try {
    const { target } = await findReactableMessageOrFail(trx, actor, messageId)
    return can(actor, 'room.read', target)
  } catch (error) {
    if (error instanceof ParentMissingError || error instanceof MessageDeletedError) return false
    throw error
  }
}

export default canReadMessage
