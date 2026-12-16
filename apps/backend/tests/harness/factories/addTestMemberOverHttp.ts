import { WorkspaceRole } from '@jalwa/shared/roles'

import addTestWorkspaceMember from './addTestWorkspaceMember.ts'
import type { TestDatabase } from '../setupTestDatabase.ts'

type AddTestMemberOverHttp = {
  signIn: (email: string) => Promise<string>
  testDatabase: TestDatabase
  organisationId: string
  workspaceId: string
  role?: WorkspaceRole
}

/**
 * Signs a new person in over HTTP, then puts them in the workspace directly, since inviting is tested on its own.
 * Returns their token, id and email.
 */
const addTestMemberOverHttp = async ({
  signIn,
  testDatabase,
  organisationId,
  workspaceId,
  role = WorkspaceRole.member,
}: AddTestMemberOverHttp) => {
  const email = `member-${crypto.randomUUID()}@example.com`
  const token = await signIn(email)
  const user = await testDatabase.db
    .selectFrom('app.user')
    .select('id')
    .where('email', '=', email)
    .executeTakeFirstOrThrow()

  await addTestWorkspaceMember(testDatabase.db, { organisationId, workspaceId, role, userId: user.id })
  return { token, userId: user.id, email }
}

export default addTestMemberOverHttp
