const DAY_MS = 24 * 60 * 60_000

/**
 * The install's id, each account's device id, and what each last told the backend. In the app's documents, which
 * uninstalling wipes, unlike the iOS Keychain: a reinstall is a new install, so the last person's pushes move off it.
 */
export type Install = {
  installId: string
  deviceIds: Record<string, string>
  sent: Record<string, { at: number; what: string }>
  // How long each account's first sync took here, for those timed
  firstSyncMs?: Record<string, number>
}

/** Whether to tell the backend again: when forced, when what it knows changed, or once a day as the heartbeat */
export const shouldSend = (last: Install['sent'][string] | undefined, what: string, now: number, force: boolean) =>
  force || last?.what !== what || now - last.at >= DAY_MS

const pick = <T>(record: Record<string, T>, userIds: Set<string>) =>
  Object.fromEntries(Object.entries(record).filter(([id]) => userIds.has(id)))

/** The install with only the accounts still on the phone */
export const keepAccounts = (install: Install, userIds: string[]): Install => {
  const keep = new Set(userIds)
  return {
    ...install,
    deviceIds: pick(install.deviceIds, keep),
    sent: pick(install.sent, keep),
    firstSyncMs: pick(install.firstSyncMs ?? {}, keep),
  }
}
