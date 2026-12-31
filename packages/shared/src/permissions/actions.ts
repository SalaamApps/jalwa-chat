// Every permission check names one of these. What each target type means is in can.ts.
export const ACTION_TARGETS = {
  'organisation.edit': 'organisation',
  'organisation.manage_owners': 'organisation',
  'workspace.create': 'organisation',
  // Changing a workspace itself, such as its name. Owners only, so it targets the organisation.
  'workspace.manage': 'organisation',
  'message.delete_own': 'organisation',
  'blocked_word.manage': 'organisation',
  'file.upload': 'organisation',
  'member.suspend': 'organisation',
  'label.manage_organisation': 'organisation',
  // Making, changing and deleting the organisation's workspace roles
  'role.manage': 'organisation',

  'workspace.edit': 'workspace',
  'room.create': 'workspace',
  'member.list': 'workspace',
  'member.invite': 'workspace',
  'member.manage_accounts': 'workspace',
  'member.link': 'workspace',
  'member.remove': 'workspace',
  'member.set_role': 'workspace',
  'label.manage': 'workspace',
  'support.open': 'workspace',
  'archive.read': 'workspace',
  // The back-office's room table, with every room's members and newest message
  'room.list': 'workspace',
  // Who changed what in the workspace and to its people, from the audit log
  'activity.read': 'workspace',

  'room.read_all': 'room',
  'room.edit': 'room',
  'room.delete': 'room',
  'room.label': 'room',
  'room.add_member': 'room',
  'room.remove_member': 'room',
  'room.set_admin': 'room',
  'room.leave': 'room',
  'room.read': 'room',
  'message.post': 'room',
  'message.post_in_broadcast': 'room',
  'message.mention_all': 'room',
  'message.delete_any': 'room',
  'message.react': 'room',
  'message.pin': 'room',
  // Message info on anyone's message: who read it, has it and reacted. The author always sees their own
  'message.view_info_any': 'room',
  'poll.close_any': 'room',
  'todo.create': 'room',
  'todo.respond': 'room',
  'todo.review_any': 'room',
} as const

export type Action = keyof typeof ACTION_TARGETS
export type TargetType = (typeof ACTION_TARGETS)[Action]

// Actions that only read. A read-only organisation still allows them.
export const READ_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  'member.list',
  'room.list',
  'activity.read',
  'room.read_all',
  'room.read',
  'message.view_info_any',
])
