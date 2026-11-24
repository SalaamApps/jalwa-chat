import type { WorkspaceRole } from '@jalwa/shared/roles'
import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The invites waiting on the person, the soonest to expire first
const selectPendingInvites = (db: Kysely<Database>) =>
  db
    .selectFrom('pending_invite')
    .selectAll()
    .orderBy('expires_at')
    .$narrowType<{ organisation_name: NotNull; workspace_name: NotNull; role: WorkspaceRole; expires_at: NotNull }>()

export default selectPendingInvites
