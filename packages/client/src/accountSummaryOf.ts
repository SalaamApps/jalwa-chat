// The parts of `GET /me` an account's summary needs
type MeForSummary = {
  user: { email: string | null; name: string | null; preferred_name: string | null }
  organisations: { handle: string; username?: string | null }[]
  workspaces: { linked_to_user_id?: string | null }[]
}

export type AccountSummary = {
  name: string
  // An email, or a managed account's organisation and username, as on its slip
  signsInWith: string
  // Linked to a parent's account in a workspace, so the parent is in its rooms
  isLinked: boolean
}

/** What the account switcher and the lock screen say about an account, from its last `GET /me` on the device. */
const accountSummaryOf = (me: MeForSummary | null): AccountSummary => {
  const managed = me?.organisations.find((organisation) => organisation.username)

  return {
    name: me?.user.preferred_name ?? me?.user.name ?? 'Account',
    signsInWith: me?.user.email ?? (managed ? `${managed.handle} / ${managed.username ?? ''}` : ''),
    isLinked: me?.workspaces.some((workspace) => workspace.linked_to_user_id) ?? false,
  }
}

export default accountSummaryOf
