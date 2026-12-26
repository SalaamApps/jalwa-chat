import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { BUILT_IN_ROLE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { LabelSelection } from '@jalwa/shared/labels'
import type { RoleReach } from '@jalwa/shared/roles'

// A person in the workspace as GET /workspaces/:id/members gives them, for admins. Read over HTTP, never synced
export type WorkspaceMember = {
  id: string
  name: string | null
  preferred_name: string | null
  title: string | null
  email: string | null
  // A managed account added an address for the email of unread messages. Missing from an older backend's answer
  has_digest_email?: boolean
  role: string
  // What their role allows. Missing from a backend from before roles were rows, where role says it
  role_id?: string
  role_actions?: string[]
  role_reach?: RoleReach
  role_name?: string | null
  via_ownership: boolean
  linked_to_user_id: string | null
  expires_at: string | null
  organisation_role: string
  managed: boolean
  username: string | null
  status: string
  label_ids: string[]
  // The organisation's workspaces they are in, of those the admin runs
  workspace_ids: string[]
  health: {
    status: string
    lastSeenAt: string | null
    // Their largest device's, as the phone app reports them
    firstSyncMs: number | null
    databaseBytes: number | null
  }
}

export type Invite = {
  id: string
  email: string
  role: string
  // The role it gives. Missing from a backend from before roles were given, where role says it
  role_id?: string | null
  role_name?: string | null
  member_expires_at: string | null
  expires_at: string
  created_at: string
}

// One of the organisation's roles, as GET /workspaces/:id/roles gives them, for choosing whom to give it
export type Role = {
  id: string
  name: string
  built_in: string | null
  actions: string[]
  reach: RoleReach
}

// What the chips above the people list narrow it to; a role chip is `role:<id>`, a label chip `label:<id>`
export type PeopleFilter = 'everyone' | 'invites' | 'guests' | 'suspended' | `role:${string}` | `label:${string}`

// Who runs the workspace, by what their roles allow rather than by name
const OWNER_ROLES: ReadonlySet<string> = new Set(getOrganisationRolesAllowing('organisation.manage_owners'))

const BUILT_IN_ACTIONS_BY_NAME: Partial<Record<string, readonly string[]>> = BUILT_IN_ROLE_ACTIONS

const roleActionsOf = (member: WorkspaceMember): readonly string[] =>
  member.role_actions ?? BUILT_IN_ACTIONS_BY_NAME[member.role] ?? []

export const isOwner = (member: WorkspaceMember) => OWNER_ROLES.has(member.organisation_role)
// Those who run the whole workspace, reading every room
export const isAdmin = (member: WorkspaceMember) => isOwner(member) || roleActionsOf(member).includes('room.read_all')
export const isSuspended = (member: WorkspaceMember) => member.status === 'suspended'

const matches = (member: WorkspaceMember, words: string[]) => {
  const text = [member.name, member.preferred_name, member.title, member.email, member.username]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase()
  return words.every((word) => text.includes(word))
}

/**
 * The people a search and a chip leave, by name. Everyone leaves out suspended people, who have their own chip, so the
 * list is of who can use the workspace now.
 */
export const peopleOf = (
  members: WorkspaceMember[],
  { query, filter }: { query: string; filter: PeopleFilter },
): WorkspaceMember[] => {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return members
    .filter((member) => {
      if (filter === 'suspended') return isSuspended(member)
      if (isSuspended(member)) return false
      if (filter.startsWith('role:')) return roleKeyOf(member) === filter.slice('role:'.length)
      if (filter === 'guests') return member.expires_at !== null
      if (filter.startsWith('label:')) return member.label_ids.includes(filter.slice('label:'.length))
      return true
    })
    .filter((member) => matches(member, words))
    .sort((first, second) => (first.name ?? '').localeCompare(second.name ?? ''))
}

// What to call them: their name, or how they sign in until they give one. A deleted account has neither
export const memberNameOf = (member: WorkspaceMember) =>
  member.name ?? member.email ?? (member.username ? `@${member.username}` : 'Deleted user')

const HEALTH_WORDS: Record<string, string> = {
  no_app: 'No app',
  notifications_off: 'Notifications off',
  inactive: 'Not seen lately',
}

// Why someone may miss messages, for the chip on their row; nothing when they get them
export const healthWordsOf = (member: WorkspaceMember): string | null => HEALTH_WORDS[member.health.status] ?? null

// Their role's id, or its name from a backend from before roles were rows
const roleKeyOf = (member: WorkspaceMember) => member.role_id ?? member.role

/**
 * A chip for each role someone in the list has, by name, which puts the built-ins in the order Admin, Manager,
 * Standard user. Owners count under the role their membership names.
 */
export const roleChipsOf = (members: WorkspaceMember[]): { filter: PeopleFilter; label: string }[] =>
  [...new Map(members.map((member) => [roleKeyOf(member), member.role_name ?? (isAdmin(member) ? 'Admin' : 'Member')]))]
    .map(([key, name]) => ({ filter: `role:${key}` as const, label: name }))
    .sort((first, second) => first.label.localeCompare(second.label))

// Their role and anything an admin should know at a glance, such as "Admin · managed account · guest"
const roleOf = (member: WorkspaceMember) => {
  if (isOwner(member)) return 'Owner'
  return member.role_name ?? (isAdmin(member) ? 'Admin' : 'Member')
}

export const roleWordsOf = (member: WorkspaceMember): string =>
  [
    roleOf(member),
    member.managed && 'managed account',
    member.linked_to_user_id && 'linked account',
    member.expires_at && 'guest',
    isSuspended(member) && 'suspended',
  ]
    .filter(Boolean)
    .join(' · ')

// What a change of labels does to the rooms they are in, from the bulk change's preview, such as "Adds Jane to 12 rooms"
export const labelChangeWordsOf = (name: string, { joins, leaves }: { joins: number; leaves: number }) => {
  const rooms = (count: number) => (count === 1 ? '1 room' : `${count} rooms`)
  if (joins === 0 && leaves === 0) return `Doesn’t change ${name}’s rooms`
  if (leaves === 0) return `Adds ${name} to ${rooms(joins)}`
  if (joins === 0) return `Takes ${name} out of ${rooms(leaves)}`
  return `Adds ${name} to ${rooms(joins)} and takes them out of ${rooms(leaves)}`
}

type LabelChoice = { labelId: string; isOn: boolean }
type LabelsInUse = {
  // The people labels that can be given now, without archived ones
  labels: { id: string; group_id: string | null }[]
  // Whether each group takes one label per person or several
  groups: { id: string; selection: LabelSelection }[]
}

/**
 * Their labels once one is given or taken off, as `PUT …/labels` takes the whole set: only labels that can be given
 * now, as the backend refuses an archived one, and one label at most from a group that takes one, so giving another
 * from it replaces the one they had.
 */
export const nextLabelIdsOf = (
  current: string[],
  { labelId, isOn }: LabelChoice,
  { labels, groups }: LabelsInUse,
): string[] => {
  const groupIdOf = new Map(labels.map((label) => [label.id, label.group_id]))
  const usable = current.filter((id) => groupIdOf.has(id) && id !== labelId)
  if (!isOn) return usable

  const groupId = groupIdOf.get(labelId) ?? null
  const isOneOnly = groups.some((group) => group.id === groupId && group.selection === LabelSelection.one)
  return [...usable.filter((id) => !isOneOnly || groupIdOf.get(id) !== groupId), labelId]
}

// The backend refuses to suspend an owner, and to remove someone who is in the workspace as an owner
export const canBeSuspended = (member: WorkspaceMember) => !isOwner(member)
export const canBeRemoved = (member: WorkspaceMember) => !member.via_ownership

// An admin reads every room, so the backend refuses a linked account
export const canRunWorkspace = (member: WorkspaceMember) => !member.linked_to_user_id && !isSuspended(member)

// Admins can reset a managed account's password, so the backend refuses to make one an owner
export const canBeOwner = (member: WorkspaceMember) => canRunWorkspace(member) && !member.managed

/**
 * Who can look after a managed account: anyone else who isn't suspended or linked themselves, a parent with a managed
 * account of their own included, and whoever looks after it now, so the picker always shows the current choice.
 */
export const mainAccountsOf = (members: WorkspaceMember[], linked: WorkspaceMember): WorkspaceMember[] =>
  members.filter(
    (member) =>
      member.id === linked.linked_to_user_id ||
      (member.id !== linked.id && !isSuspended(member) && member.linked_to_user_id === null),
  )

const peopleWordsOf = (count: number) => (count === 1 ? '1 person' : `${count.toLocaleString()} people`)

/**
 * What a change to several people does to their rooms, from the bulk change's preview, such as "Adds 3 people to
 * rooms and takes 1 person out of rooms". Counts people, as rooms differ from one person to the next.
 */
export const bulkChangeWordsOf = (people: { joins: number; leaves: number }[]) => {
  const joining = people.filter(({ joins }) => joins > 0).length
  const leaving = people.filter(({ leaves }) => leaves > 0).length
  if (joining === 0 && leaving === 0) return 'Doesn’t change anyone’s rooms'
  if (leaving === 0) return `Adds ${peopleWordsOf(joining)} to rooms`
  if (joining === 0) return `Takes ${peopleWordsOf(leaving)} out of rooms`
  return `Adds ${peopleWordsOf(joining)} to rooms and takes ${peopleWordsOf(leaving)} out of rooms`
}
