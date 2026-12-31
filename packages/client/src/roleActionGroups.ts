import type { Action } from '@jalwa/shared/permissions/actions'

// What each action a role may hold lets someone do, in groups, for the dialog that changes a role. Every action an
// owner has in a workspace is here, as a role may hold any of them. The room actions apply to every room when the role
// reads every room, and otherwise to the rooms they're in.
export const ROLE_ACTION_GROUPS: { title: string; actions: { action: Action; label: string }[] }[] = [
  {
    title: 'People',
    actions: [
      { action: 'member.list', label: 'See the people list' },
      { action: 'member.invite', label: 'Invite people' },
      { action: 'member.manage_accounts', label: 'Make managed accounts and reset their passwords' },
      { action: 'member.link', label: 'Link accounts to the people who look after them' },
      { action: 'member.remove', label: 'Remove people from the workspace' },
      { action: 'member.set_role', label: 'Change people’s roles' },
      { action: 'label.manage', label: 'Make labels and put them on people' },
    ],
  },
  {
    title: 'Rooms',
    actions: [
      { action: 'room.create', label: 'Make rooms' },
      { action: 'room.read_all', label: 'Read every room' },
      { action: 'room.list', label: 'See the table of every room' },
      { action: 'room.edit', label: 'Change rooms' },
      { action: 'room.delete', label: 'Delete rooms' },
      { action: 'room.label', label: 'Put labels on rooms' },
      { action: 'room.add_member', label: 'Add people to rooms' },
      { action: 'room.remove_member', label: 'Take people out of rooms' },
      { action: 'room.set_admin', label: 'Make room admins' },
    ],
  },
  {
    title: 'Messages',
    actions: [
      { action: 'room.read', label: 'Read messages' },
      { action: 'message.post', label: 'Send messages' },
      { action: 'message.post_in_broadcast', label: 'Send in broadcast rooms' },
      { action: 'message.mention_all', label: 'Mention everyone' },
      { action: 'message.react', label: 'React to messages' },
      { action: 'message.pin', label: 'Pin messages' },
      { action: 'message.view_info_any', label: 'See who read and reacted to anyone’s messages' },
      { action: 'message.delete_any', label: 'Delete anyone’s messages' },
      { action: 'poll.close_any', label: 'Close anyone’s polls' },
    ],
  },
  {
    title: 'Tasks',
    actions: [
      { action: 'todo.create', label: 'Set tasks' },
      { action: 'todo.respond', label: 'Hand in tasks' },
      { action: 'todo.review_any', label: 'Review anyone’s tasks' },
    ],
  },
  {
    title: 'The workspace',
    actions: [
      { action: 'workspace.edit', label: 'Change the workspace’s settings' },
      { action: 'archive.read', label: 'Read the message archive' },
      { action: 'activity.read', label: 'See the activity log' },
      { action: 'support.open', label: 'Message the admins' },
    ],
  },
]
