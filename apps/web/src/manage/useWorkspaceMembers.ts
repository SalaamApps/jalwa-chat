import type { Invite, WorkspaceMember } from '@jalwa/client/workspaceMembers'

import useRequest from '../components/useRequest.ts'

// The workspace's people for its admins, read over HTTP as they never sync, and read again after each change
const useWorkspaceMembers = (workspaceId: string) => {
  const { data, error, reload } = useRequest<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`)
  return { members: data?.members ?? null, error, reload }
}

export const useWorkspaceInvites = (workspaceId: string) => {
  const { data, error, reload } = useRequest<{ invites: Invite[] }>(`/workspaces/${workspaceId}/invites`)
  return { invites: data?.invites ?? [], error, reload }
}

export default useWorkspaceMembers
