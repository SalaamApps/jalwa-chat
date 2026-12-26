import {
  selectOrganisationMemberships,
  selectRoomMemberships,
  selectWorkspaceMemberships,
} from '@jalwa/client/queries/selectMemberships'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import actionsOf from '@jalwa/shared/permissions/actionsOf'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { BUILT_IN_ROLE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { RoleReach } from '@jalwa/shared/roles'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

const BUILT_IN_ACTIONS_BY_NAME: Partial<Record<string, readonly string[]>> = BUILT_IN_ROLE_ACTIONS

/**
 * The same facts the backend checks permissions with, built from the person's synced rows and kept live, so the app
 * hides what they cannot do. Pass it to can from @jalwa/shared. The backend still decides.
 */
const useActor = (userId: string): Actor => {
  const db = useClientDatabase()
  const { data: organisations } = useQuery(selectOrganisationMemberships(db, { userId }))
  const { data: workspaces } = useQuery(selectWorkspaceMemberships(db, { userId }))
  const { data: rooms } = useQuery(selectRoomMemberships(db, { userId }))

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
            // A row synced before roles were rows has only the role's name, which is a built-in's
            actions: actionsOf(
              parseJsonColumn<readonly string[]>(row.role_actions, BUILT_IN_ACTIONS_BY_NAME[row.role] ?? []),
            ),
            reach: row.role_reach ?? RoleReach.workspace,
            expiresAt: row.expires_at ? new Date(row.expires_at) : null,
            // Null on a row synced before the column came, which counts as on
            supportEnabled: row.support_enabled !== 0,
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
