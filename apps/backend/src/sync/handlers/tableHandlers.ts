import type { TableHandler } from '../UploadContext.ts'
import attachmentHandler from './attachmentHandler.ts'
import calendarEventHandler from './calendarEventHandler.ts'
import hiddenPersonHandler from './hiddenPersonHandler.ts'
import messageAcknowledgementHandler from './messageAcknowledgementHandler.ts'
import messageForwardHandler from './messageForwardHandler.ts'
import messageHandler from './messageHandler.ts'
import messagePinHandler from './messagePinHandler.ts'
import messageReactionHandler from './messageReactionHandler.ts'
import pollHandler from './pollHandler.ts'
import pollVoteHandler from './pollVoteHandler.ts'
import readCursorHandler from './readCursorHandler.ts'
import roomPreferenceHandler from './roomPreferenceHandler.ts'
import savedMessageHandler from './savedMessageHandler.ts'
import scheduledMessageHandler from './scheduledMessageHandler.ts'
import todoHandler from './todoHandler.ts'
import todoResponseHandler from './todoResponseHandler.ts'
import todoReviewHandler from './todoReviewHandler.ts'
import unheardVoiceNoteHandler from './unheardVoiceNoteHandler.ts'
import userPreferenceHandler from './userPreferenceHandler.ts'
import writeRejectionHandler from './writeRejectionHandler.ts'

// Every table a device may write, by the name PowerSync gives it. A write to any other table is rejected.
const TABLE_HANDLERS = new Map<string, TableHandler>([
  ['message', messageHandler],
  ['attachment', attachmentHandler],
  ['message_reaction', messageReactionHandler],
  ['message_acknowledgement', messageAcknowledgementHandler],
  ['poll', pollHandler],
  ['poll_vote', pollVoteHandler],
  ['calendar_event', calendarEventHandler],
  ['message_pin', messagePinHandler],
  ['message_forward', messageForwardHandler],
  ['todo', todoHandler],
  ['todo_response', todoResponseHandler],
  ['todo_review', todoReviewHandler],
  ['read_cursor', readCursorHandler],
  ['room_preference', roomPreferenceHandler],
  ['user_preference', userPreferenceHandler],
  ['saved_message', savedMessageHandler],
  ['scheduled_message', scheduledMessageHandler],
  ['hidden_person', hiddenPersonHandler],
  ['unheard_voice_note', unheardVoiceNoteHandler],
  ['write_rejection', writeRejectionHandler],
])

export default TABLE_HANDLERS
