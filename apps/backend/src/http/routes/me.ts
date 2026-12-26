import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import {
  CHIP_LABELS_MAX,
  EMAIL_MAX_LENGTH,
  GROUPING_GROUPS_MAX,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  QUICK_REACTIONS_MAX,
} from '@jalwa/shared/limits'
import { DigestFrequency, NotificationLevel, RoomSort, SavedSort, TaskSort } from '@jalwa/shared/preferences'
import { Hono } from 'hono'
import { z } from 'zod'

import chooseOwnPassword from '../../domains/accounts/chooseOwnPassword.ts'
import setSessionPasscode from '../../domains/accounts/setSessionPasscode.ts'
import changeEmail from '../../domains/accounts/changeEmail.ts'
import setDigestEmail from '../../domains/accounts/setDigestEmail.ts'
import HasEmailError from '../../errors/HasEmailError.ts'
import keepAccount from '../../domains/accounts/keepAccount.ts'
import requestSignInCode from '../../domains/accounts/requestSignInCode.ts'
import scheduleAccountDeletion from '../../domains/accounts/scheduleAccountDeletion.ts'
import updateProfile from '../../domains/accounts/updateProfile.ts'
import findPendingInvites from '../../domains/members/findPendingInvites.ts'
import setUserPreference from '../../domains/preferences/setUserPreference.ts'
import parseJson from '../parseJson.ts'
import requireActor from '../requireActor.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { DIGEST_EMAIL_CODES_PER_USER_PER_DAY, SIGN_IN_CODE_REQUESTS_PER_EMAIL } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import requireSession, { type SessionEnv } from '../requireSession.ts'
import { ProfileSchema } from '../validators.ts'

const EmailSchema = z.object({ email: z.email().max(EMAIL_MAX_LENGTH) })
const CodeSchema = z.object({ code: z.string().trim().min(1).max(20) })
const ChangeEmailSchema = EmailSchema.extend(CodeSchema.shape)

const me = new Hono<SessionEnv>().use(requireSession)

me.get('/', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select((eb) => [
      'id',
      'email',
      'digest_email',
      'name',
      'preferred_name',
      'title',
      // When an account they asked to delete goes, unless they keep it
      'deletion_due_at as deletionDueAt',
      // Signed in with a sign-in slip's password, which they replace before anything else
      eb
        .exists(
          eb
            .selectFrom('app.password_credential')
            .select('user_id')
            .whereRef('app.password_credential.user_id', '=', 'app.user.id')
            .where('app.password_credential.must_change', '=', true),
        )
        .as('mustChangePassword'),
    ])
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()

  if (!user) throw new NotFoundError('account')

  const [organisations, workspaces] = await Promise.all([
    c.var.db
      .selectFrom('sync.organisation_member')
      .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
      .select([
        'app.organisation.id',
        'app.organisation.name',
        'app.organisation.handle',
        'sync.organisation_member.role',
        'sync.organisation_member.status',
        // A managed account's, which it signs in with
        'sync.organisation_member.username',
      ])
      .where('sync.organisation_member.user_id', '=', user.id)
      .where('app.organisation.deleted_at', 'is', null)
      .execute(),
    c.var.db
      .selectFrom('sync.workspace_member')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.workspace_member.workspace_id')
      .select([
        'app.workspace.id',
        'app.workspace.organisation_id',
        'app.workspace.name',
        'sync.workspace_member.role',
        (eb) =>
          eb
            .selectFrom('app.role')
            .select('app.role.name')
            .whereRef('app.role.id', '=', 'sync.workspace_member.role_id')
            .as('role_name'),
        'sync.workspace_member.expires_at',
        'sync.workspace_member.linked_to_user_id',
      ])
      .where('sync.workspace_member.user_id', '=', user.id)
      .where('app.workspace.deleted_at', 'is', null)
      .execute(),
  ])

  // Whether this server lets anyone signed in start an organisation, so the app offers it only where it works, and
  // whether this session has a passcode
  return c.json({
    user,
    organisations,
    workspaces,
    canCreateOrganisation: c.var.config.SIGNUP === 'open',
    session: { hasPasscode: c.var.session.hasPasscode },
  })
})

// At least 6 digits, as a pupil can watch a teacher type it
const SetPasscodeSchema = z.object({
  passcode: z
    .string()
    .regex(/^\d{6,12}$/)
    .nullable(),
})

// Sets, changes or removes this session's passcode, for a computer several people share. Turning it on keeps this
// device unlocked, with the proof it answers with
me.put('/session/passcode', async (c) => {
  const { passcode } = await parseJson(c, SetPasscodeSchema)
  return c.json(await setSessionPasscode(c.var.db, c.var.session.id, passcode))
})

const ChoosePasswordSchema = z.object({ password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH) })

me.put('/password', async (c) => {
  const { password } = await parseJson(c, ChoosePasswordSchema)
  const { userId, id: sessionId } = c.var.session
  await c.var.db.transaction().execute((trx) => chooseOwnPassword(trx, { userId, sessionId, password }))
  return c.body(null, 204)
})

me.get('/invites', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()

  const invites = user?.email ? await findPendingInvites(c.var.db, user.email) : []
  return c.json({ invites })
})

const SetUserPreferenceSchema = z.object({
  defaultNotificationLevel: z.enum(NotificationLevel).optional(),
  digest: z.enum(DigestFrequency).optional(),
  quietHoursStart: z.string().nullable().optional(),
  quietHoursEnd: z.string().nullable().optional(),
  language: z.string().min(2).max(35).nullable().optional(),
  quickReactions: z.array(z.string().min(1).max(32)).max(QUICK_REACTIONS_MAX).nullable().optional(),
  groupingGroupIds: z.array(z.uuid()).max(GROUPING_GROUPS_MAX).nullable().optional(),
  chipLabelIds: z.array(z.uuid()).max(CHIP_LABELS_MAX).nullable().optional(),
  roomSort: z.enum(RoomSort).nullable().optional(),
  savedSort: z.enum(SavedSort).nullable().optional(),
  taskSort: z.enum(TaskSort).nullable().optional(),
  updatedAt: z.coerce.date().optional(),
})

me.put('/preference', requireActor, async (c) => {
  const { updatedAt = new Date(), ...changes } = await parseJson(c, SetUserPreferenceSchema)
  const id = makeKeyedId('user_preference', c.var.actor.userId)

  await c.var.db.transaction().execute((trx) => setUserPreference(trx, c.var.actor, { id, changes, updatedAt }))

  return c.body(null, 204)
})

me.put('/profile', async (c) => {
  const changes = await parseJson(c, ProfileSchema)

  await c.var.db.transaction().execute((trx) => updateProfile(trx, c.var.session.userId, changes))

  return c.body(null, 204)
})

me.post('/email/code', async (c) => {
  const { email } = await parseJson(c, EmailSchema)
  // A managed account signs in with its slip, not an email, so nothing is sent for one, as changing it is refused
  const user = await c.var.db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()
  if (!user?.email) {
    throw new ManagedAccountError('Your organisation manages this account, so it has no email to change.')
  }

  await consumeRateLimit(c.var.db, `change_email:user:${c.var.session.userId}`, SIGN_IN_CODE_REQUESTS_PER_EMAIL)

  await requestSignInCode(c.var.db, c.var.mailer, {
    email,
    secretKey: c.var.config.SECRET_KEY,
    purpose: 'change_email',
  })
  return c.body(null, 204)
})

me.put('/email', async (c) => {
  const { email, code } = await parseJson(c, ChangeEmailSchema)

  const user = await changeEmail(c.var.db, {
    userId: c.var.session.userId,
    email,
    code,
    secretKey: c.var.config.SECRET_KEY,
  })
  return c.json({ user })
})

// Emails a code to the address a managed account would get the email of unread messages at
me.post('/digest-email/code', async (c) => {
  const { email } = await parseJson(c, EmailSchema)
  const user = await c.var.db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()
  if (user?.email) throw new HasEmailError()

  await consumeRateLimit(c.var.db, `digest_email:user:${c.var.session.userId}`, SIGN_IN_CODE_REQUESTS_PER_EMAIL)
  await consumeRateLimit(c.var.db, `digest_email:user_day:${c.var.session.userId}`, DIGEST_EMAIL_CODES_PER_USER_PER_DAY)

  await requestSignInCode(c.var.db, c.var.mailer, {
    email,
    secretKey: c.var.config.SECRET_KEY,
    purpose: 'digest_email',
  })
  return c.body(null, 204)
})

me.put('/digest-email', async (c) => {
  const { email, code } = await parseJson(c, ChangeEmailSchema)

  const user = await setDigestEmail(c.var.db, {
    userId: c.var.session.userId,
    email,
    code,
    secretKey: c.var.config.SECRET_KEY,
  })
  return c.json({ user })
})

// Stops the email of unread messages going to that address. Nothing to prove: it only takes an address away
me.delete('/digest-email', async (c) => {
  await c.var.db
    .updateTable('app.user')
    .set({ digest_email: null, updated_at: new Date() })
    .where('id', '=', c.var.session.userId)
    .execute()
  return c.body(null, 204)
})

// Emails a code to their own address, which they type in to delete their account
me.post('/deletion/code', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()
  if (!user?.email) throw new ManagedAccountError()

  await consumeRateLimit(c.var.db, `delete_account:user:${c.var.session.userId}`, SIGN_IN_CODE_REQUESTS_PER_EMAIL)

  await requestSignInCode(c.var.db, c.var.mailer, {
    email: user.email,
    secretKey: c.var.config.SECRET_KEY,
    purpose: 'delete_account',
  })
  return c.body(null, 204)
})

// Deletes their account in 30 days, signing them out everywhere now
me.post('/deletion', async (c) => {
  const { code } = await parseJson(c, CodeSchema)

  const { deletionDueAt } = await scheduleAccountDeletion(c.var.db, {
    userId: c.var.session.userId,
    code,
    secretKey: c.var.config.SECRET_KEY,
  })
  return c.json({ deletionDueAt })
})

// Keeps an account they asked to delete, signed in again before the day
me.delete('/deletion', async (c) => {
  await keepAccount(c.var.db, c.var.session.userId)

  return c.body(null, 204)
})

export default me
