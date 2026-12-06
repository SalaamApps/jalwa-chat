// The parts of expo-updates this uses, passed in so the waiting can be tested without React Native
type UpdatesApi = {
  checkForUpdateAsync: () => Promise<{ isAvailable: boolean }>
  fetchUpdateAsync: () => Promise<{ isNew: boolean }>
}

const waitFor = (ms: number) =>
  new Promise<false>((resolve) => {
    setTimeout(() => {
      resolve(false)
    }, ms)
  })

const fetchNewUpdate = async (updates: UpdatesApi) => {
  const check = await updates.checkForUpdateAsync()
  if (!check.isAvailable) return false

  const fetched = await updates.fetchUpdateAsync()
  return fetched.isNew
}

/**
 * Asks for an update and downloads it, giving up after `budgetMs`. True only when a new one is downloaded in time; a
 * failure or running out of time is false, so the app opens either way. One still downloading when time runs out is
 * used from the next launch.
 */
const waitForStartupUpdate = (updates: UpdatesApi, budgetMs: number): Promise<boolean> =>
  Promise.race([fetchNewUpdate(updates), waitFor(budgetMs)]).catch((error: unknown) => {
    console.warn('[UPDATES] Could not fetch an update on first launch', error)
    return false
  })

export default waitForStartupUpdate
