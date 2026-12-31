export type MessageActionId =
  | 'thread'
  | 'quote'
  | 'copy'
  | 'link'
  | 'edit'
  | 'save'
  | 'remind'
  | 'unread'
  | 'task'
  | 'forward'
  | 'select'
  | 'pin'
  | 'info'
  | 'report'
  | 'hide'
  | 'delete'

export type MessageAction = { id: MessageActionId; label: string; isDestructive?: boolean }

type Context = {
  isMine: boolean
  hasText: boolean
  // A poll, a task or an event, which keep to their room
  isPollTaskOrEvent: boolean
  // A forwarded copy, whose text belongs to the original's author
  isForward: boolean
  isPinned: boolean
  // Saved without a reminder. A message with a reminder is in Reminders, not Saved
  isSaved: boolean
  hasReminder: boolean
  canPost: boolean
  // May send tasks here, so may make a task from any message
  canMakeTask: boolean
  canPin: boolean
  // Gets the room's receipts, which Message info reads: all but members of a broadcast room who can't post in it
  seesReceipts: boolean
  canDeleteAny: boolean
  // May delete their own messages, which a read-only organisation takes away
  canDeleteOwn: boolean
  // The room lets its messages be forwarded
  allowsForwarding: boolean
  // The author runs the room or workspace, and can't be hidden
  isAuthorAdmin: boolean
  // Shown in a thread, where replies go to the thread and quoting is the room's
  isInThread: boolean
}

// The server takes an edit only from someone who may still post here. Also what ↑ in the web's composer edits
export const isEditable = (
  context: Pick<Context, 'isMine' | 'hasText' | 'isPollTaskOrEvent' | 'isForward' | 'canPost'>,
): boolean => context.isMine && context.hasText && !context.isPollTaskOrEvent && !context.isForward && context.canPost

/**
 * What a message's menu offers, the phone's focus view or the web's menu: only what this person may do with this
 * message, as the server checks again.
 */
const messageActionsOf = (context: Context): MessageAction[] => {
  const actions: MessageAction[] = []
  const add = (isShown: boolean, action: MessageAction) => {
    if (isShown) actions.push(action)
  }

  // A task's thread is private to each person, so a task gets none in public
  add(context.canPost && !context.isInThread && !context.isPollTaskOrEvent, {
    id: 'thread',
    label: 'Reply in thread',
  })
  add(context.canPost && !context.isInThread, { id: 'quote', label: 'Reply' })
  add(context.hasText, { id: 'copy', label: 'Copy' })
  // A link that opens the room at the message, for those in the room; a thread's replies are private to some
  add(!context.isInThread, { id: 'link', label: 'Copy link' })
  add(isEditable(context), {
    id: 'edit',
    label: 'Edit',
  })
  add(!context.hasReminder, {
    id: 'save',
    label: context.isSaved ? 'Unsave' : 'Save',
  })
  add(true, { id: 'remind', label: context.hasReminder ? 'Change reminder' : 'Remind me' })
  // The room opens at this message next time, under the "New messages" line. A thread's replies have their own place
  add(!context.isMine && !context.isInThread, { id: 'unread', label: 'Mark as unread' })
  // A new task in the room that quotes this message, so a voice note or photo can be set as work openly
  add(context.canPost && context.canMakeTask && !context.isInThread && !context.isPollTaskOrEvent, {
    id: 'task',
    label: 'Make a task',
  })
  add(context.allowsForwarding && !context.isPollTaskOrEvent, {
    id: 'forward',
    label: 'Forward',
  })
  // Picks this and more of the room's messages to forward together
  add(context.allowsForwarding && !context.isPollTaskOrEvent && !context.isInThread, { id: 'select', label: 'Select' })
  add(context.canPin, { id: 'pin', label: context.isPinned ? 'Unpin' : 'Pin' })
  add(context.isMine || context.seesReceipts, { id: 'info', label: 'Message info' })
  add(!context.isMine, { id: 'report', label: 'Report to admins' })
  add(!context.isMine && !context.isAuthorAdmin, { id: 'hide', label: 'Hide this person' })
  add((context.isMine && context.canDeleteOwn) || context.canDeleteAny, {
    id: 'delete',
    label: 'Delete',
    isDestructive: true,
  })
  return actions
}

export default messageActionsOf
