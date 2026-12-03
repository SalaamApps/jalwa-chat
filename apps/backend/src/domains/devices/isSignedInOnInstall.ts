import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'

/**
 * Whether a person is signed in on this install of the app. Its id is made on the phone and never goes in a push, so
 * Apple and Google, who carry a push's receipt, can't use it.
 */
const isSignedInOnInstall = async (
  db: DatabaseExecutor,
  { userId, installId }: { userId: string; installId: string },
): Promise<boolean> =>
  Boolean(
    await db
      .selectFrom('app.device')
      .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
      .select('app.device.id')
      .where('app.device.user_id', '=', userId)
      .where('app.device.install_id', '=', installId)
      .where('app.session.revoked_at', 'is', null)
      .executeTakeFirst(),
  )

export default isSignedInOnInstall
