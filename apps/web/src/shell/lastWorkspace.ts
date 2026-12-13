// The workspace each account last had open on this computer, so the app opens where they left it
const keyOf = (userId: string) => `jalwa:last-workspace:${userId}`

export const readLastWorkspaceId = (userId: string) => localStorage.getItem(keyOf(userId))

export const writeLastWorkspaceId = (userId: string, workspaceId: string) => {
  localStorage.setItem(keyOf(userId), workspaceId)
}
