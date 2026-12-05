import type { IconName } from '../components/Icon.tsx'

export type MessageActionId =
  | 'thread'
  | 'quote'
  | 'copy'
  | 'link'
  | 'edit'
  | 'save'
  | 'remind'
  | 'forward'
  | 'pin'
  | 'info'
  | 'report'
  | 'hide'
  | 'delete'

export type MessageAction = { id: MessageActionId; label: string; icon: IconName; isDestructive?: boolean }

type Context = {
  isMine: boolean
  hasText: boolean
  // A poll or a task, which keep to their room
  isPollOrTask: boolean
  // A forwarded copy, whose text belongs to the original's author
  isForward: boolean
  isPinned: boolean
  // Saved without a reminder. A message with a reminder is in Reminders, not Saved
  isSaved: boolean
  hasReminder: boolean
  canPost: boolean
  canPin: boolean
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

/**
 * What the message focus view offers, only what this person may do with this message, as the server checks again.
 */
const messageActionsOf = (context: Context): MessageAction[] => {
  const actions: MessageAction[] = []
  const add = (isShown: boolean, action: MessageAction) => {
    if (isShown) actions.push(action)
  }

  // A task's thread is private to each person, so a task gets none in public
  add(context.canPost && !context.isInThread && !context.isPollOrTask, {
    id: 'thread',
    label: 'Reply in thread',
    icon: 'chatbubbles-outline',
  })
  add(context.canPost && !context.isInThread, { id: 'quote', label: 'Reply', icon: 'arrow-undo-outline' })
  add(context.hasText, { id: 'copy', label: 'Copy', icon: 'copy-outline' })
  // A link that opens the room at the message, for those in the room; a thread's replies are private to some
  add(!context.isInThread, { id: 'link', label: 'Copy link', icon: 'link-outline' })
  // The server takes an edit only from someone who may still post here
  add(context.isMine && context.hasText && !context.isPollOrTask && !context.isForward && context.canPost, {
    id: 'edit',
    label: 'Edit',
    icon: 'create-outline',
  })
  add(!context.hasReminder, {
    id: 'save',
    label: context.isSaved ? 'Unsave' : 'Save',
    icon: context.isSaved ? 'bookmark' : 'bookmark-outline',
  })
  add(true, { id: 'remind', label: context.hasReminder ? 'Change reminder' : 'Remind me', icon: 'alarm-outline' })
  add(context.allowsForwarding && !context.isPollOrTask, {
    id: 'forward',
    label: 'Forward',
    icon: 'arrow-redo-outline',
  })
  add(context.canPin, { id: 'pin', label: context.isPinned ? 'Unpin' : 'Pin', icon: 'pin-outline' })
  add(context.isMine, { id: 'info', label: 'Message info', icon: 'information-circle-outline' })
  add(!context.isMine, { id: 'report', label: 'Report to admins', icon: 'flag-outline' })
  add(!context.isMine && !context.isAuthorAdmin, { id: 'hide', label: 'Hide this person', icon: 'eye-off-outline' })
  add((context.isMine && context.canDeleteOwn) || context.canDeleteAny, {
    id: 'delete',
    label: 'Delete',
    icon: 'trash-outline',
    isDestructive: true,
  })
  return actions
}

export default messageActionsOf
