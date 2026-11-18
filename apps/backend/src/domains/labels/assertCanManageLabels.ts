import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'

import assertCan from '../../permissions/assertCan.ts'

type LabelScope = {
  organisationId: string
  // Empty for labels of the whole organisation
  workspaceId: string | null
}

// Owners make and change the organisation's labels, and workspace admins their workspace's
const assertCanManageLabels = (actor: Actor, { organisationId, workspaceId }: LabelScope, options: CanOptions = {}) => {
  if (workspaceId) {
    assertCan(actor, 'label.manage', { type: 'workspace', organisationId, workspaceId }, options)
    return
  }
  assertCan(actor, 'label.manage_organisation', { type: 'organisation', organisationId }, options)
}

export default assertCanManageLabels
