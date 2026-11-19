import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { MemberStatus, OrganisationRole, RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

type OrganisationRow = {
  organisation_id: string
  role: OrganisationRole
  status: MemberStatus
  organisation_read_only_at: string | null
}
type WorkspaceRow = { workspace_id: string; organisation_id: string; role: WorkspaceRole; expires_at: string | null }
type RoomRow = { room_id: string; workspace_id: string; role: RoomRole }

/**
 * The same facts the backend checks permissions with, built from the person's synced rows, so the app hides what
 * they cannot do. The backend still decides.
 */
const useActor = (userId: string): Actor => {
  const { data: organisations } = useQuery<OrganisationRow>(
    'SELECT organisation_id, role, status, organisation_read_only_at FROM organisation_member WHERE user_id = ?',
    [userId],
  )
  const { data: workspaces } = useQuery<WorkspaceRow>(
    'SELECT workspace_id, organisation_id, role, expires_at FROM workspace_member WHERE user_id = ?',
    [userId],
  )
  const { data: rooms } = useQuery<RoomRow>(
    'SELECT room_id, workspace_id, role FROM room_member WHERE user_id = ? AND left_at IS NULL',
    [userId],
  )

  return useMemo(
    () => ({
      userId,
      organisations: new Map(
        organisations.map((row) => [
          row.organisation_id,
          {
            role: row.role,
            status: row.status,
            readOnlyAt: row.organisation_read_only_at ? new Date(row.organisation_read_only_at) : null,
          },
        ]),
      ),
      workspaces: new Map(
        workspaces.map((row) => [
          row.workspace_id,
          {
            organisationId: row.organisation_id,
            role: row.role,
            expiresAt: row.expires_at ? new Date(row.expires_at) : null,
          },
        ]),
      ),
      rooms: new Map(
        rooms.map((row) => [row.room_id, { workspaceId: row.workspace_id, role: row.role, periodIds: null }]),
      ),
    }),
    [userId, organisations, workspaces, rooms],
  )
}

export default useActor
