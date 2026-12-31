// keep in sync with ACTIVITY_PAGE_SIZE in the backend
export const ACTIVITY_PAGE_SIZE = 100

// keep in sync with listWorkspaceActivity in the backend
export type ActivityEvent = {
  id: string
  action: string
  subject_type: string
  subject_id: string
  actor_user_id: string | null
  actor_name: string | null
  subject_name: string | null
  created_at: string
}

// What each audit action did, after the name of who did it, such as "suspended Sam Carter"
const WORDS_BY_ACTION = new Map<string, (subject: string) => string>([
  ['member.invite', (subject) => `invited ${subject}`],
  ['member.revoke_invite', (subject) => `withdrew the invite for ${subject}`],
  ['member.accept_invite', () => 'joined the workspace'],
  ['member.create_managed_account', (subject) => `made a managed account for ${subject}`],
  ['member.add_managed_account', (subject) => `brought in ${subject} from another workspace`],
  ['member.import', () => 'imported people from a file'],
  ['member.bulk_change', () => 'changed several people at once'],
  ['member.reset_password', (subject) => `reset the password of ${subject}`],
  ['member.add_email', (subject) => `gave ${subject} an email address to sign in with`],
  ['member.update_profile', (subject) => `renamed ${subject}`],
  ['member.link_account', (subject) => `linked ${subject} to the person who looks after it`],
  ['member.unlink_account', (subject) => `unlinked ${subject} from the person who looked after it`],
  ['member.set_role', (subject) => `changed the role of ${subject}`],
  ['member.set_labels', (subject) => `changed the labels of ${subject}`],
  ['member.suspend', (subject) => `suspended ${subject}`],
  ['member.unsuspend', (subject) => `let ${subject} back in`],
  ['member.remove', (subject) => `removed ${subject} from the workspace`],
  ['member.guest_ended', (subject) => `ended the guest time of ${subject}`],
  ['room.create', (subject) => `made the room ${subject}`],
  ['room.update', (subject) => `changed the room ${subject}`],
  ['room.delete', (subject) => `deleted the room ${subject}`],
  ['room.add_member', (subject) => `added people to ${subject}`],
  ['room.remove_member', (subject) => `took ${subject} out of a room`],
  ['room.set_labels', (subject) => `changed the labels of ${subject}`],
  ['room.add_person_label', (subject) => `made a label bring people into ${subject}`],
  ['room.remove_person_label', (subject) => `stopped a label bringing people into ${subject}`],
  ['room.add_admin', (subject) => `made ${subject} a room admin`],
  ['room.remove_admin', (subject) => `took away room admin from ${subject}`],
  ['label.create', (subject) => `made the label ${subject}`],
  ['label.update', (subject) => `changed the label ${subject}`],
  ['label.delete', (subject) => `deleted the label ${subject}`],
  ['label_group.create', (subject) => `made the label group ${subject}`],
  ['label_group.update', (subject) => `changed the label group ${subject}`],
  ['label_group.delete', (subject) => `deleted the label group ${subject}`],
  ['workspace.create', (subject) => `made the workspace ${subject}`],
  ['workspace.update', () => 'changed the workspace’s name or time zone'],
  ['workspace.set_quiet_hours', () => 'changed the quiet hours'],
  ['workspace.set_support', () => 'turned Message the admins on or off'],
  ['workspace.support_pushes_on', (subject) => `turned support notifications on for ${subject}`],
  ['workspace.support_pushes_off', (subject) => `turned support notifications off for ${subject}`],
  ['workspace.set_default_grouping', () => 'changed how everyone’s rooms are grouped'],
  ['workspace.set_admins_hold_all', () => 'changed what admins’ devices hold'],
  ['message.delete_any', () => 'deleted someone else’s message'],
  ['message.report_admin', () => 'reported a message to the admins'],
  ['blocked_word.update', () => 'changed the blocked words'],
  ['organisation.create', () => 'started the organisation'],
  ['organisation.update', () => 'changed the organisation’s name or handle'],
  ['organisation.add_owner', (subject) => `made ${subject} an owner`],
  ['organisation.remove_owner', (subject) => `took away owner from ${subject}`],
  ['organisation.set_archive_retention', () => 'changed how long the archive keeps messages'],
  ['organisation.make_read_only', () => 'made the organisation read-only'],
  ['organisation.make_writable', () => 'let the organisation be changed again'],
  ['message.nudge', (subject) => `nudged ${subject} about a message`],
  ['account.delete', () => 'deleted their account'],
  ['account.guest_deleted', () => 'deleted the account of a guest whose time was up'],
  ['account.deletion_scheduled', () => 'asked to delete their account in 30 days'],
  ['account.deletion_cancelled', () => 'kept their account, which they had asked to delete'],
])

// What a subject is called once its name is gone, such as a deleted label
const UNNAMED_BY_TYPE = new Map([
  ['user', 'a deleted account'],
  ['room', 'a deleted room'],
  ['label', 'a deleted label'],
  ['label_group', 'a deleted group'],
  ['invite', 'someone'],
])

// One line of the activity log, such as "Ali Hassan suspended Sam Carter"
const activityWordsOf = (event: ActivityEvent) => {
  const actor = event.actor_user_id ? (event.actor_name ?? 'Someone') : 'Jalwa'
  const subject = event.subject_name ?? UNNAMED_BY_TYPE.get(event.subject_type) ?? 'something'
  const words = WORDS_BY_ACTION.get(event.action)
  return `${actor} ${words ? words(subject) : `did ${event.action.replaceAll(/[._]/g, ' ')}`}`
}

export default activityWordsOf
