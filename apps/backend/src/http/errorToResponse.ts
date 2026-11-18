import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import AlreadyMemberError from '../errors/AlreadyMemberError.ts'
import AppError from '../errors/AppError.ts'
import CannotHideAdminError from '../errors/CannotHideAdminError.ts'
import CannotRemoveOwnerError from '../errors/CannotRemoveOwnerError.ts'
import EditedElsewhereError from '../errors/EditedElsewhereError.ts'
import FileAlreadyAttachedError from '../errors/FileAlreadyAttachedError.ts'
import FileNeverUploadedError from '../errors/FileNeverUploadedError.ts'
import FileNotUploadedError from '../errors/FileNotUploadedError.ts'
import FileTooLargeError from '../errors/FileTooLargeError.ts'
import ForbiddenError from '../errors/ForbiddenError.ts'
import ForwardMismatchError from '../errors/ForwardMismatchError.ts'
import ForwardNotAllowedError from '../errors/ForwardNotAllowedError.ts'
import EmailTakenError from '../errors/EmailTakenError.ts'
import HandleTakenError from '../errors/HandleTakenError.ts'
import IdConflictError from '../errors/IdConflictError.ts'
import InvalidCredentialsError from '../errors/InvalidCredentialsError.ts'
import LastOwnerError from '../errors/LastOwnerError.ts'
import ManagedAccountError from '../errors/ManagedAccountError.ts'
import InvalidLinkError from '../errors/InvalidLinkError.ts'
import InviteUnavailableError from '../errors/InviteUnavailableError.ts'
import NotFoundError from '../errors/NotFoundError.ts'
import PollClosedError from '../errors/PollClosedError.ts'
import AppNewerThanServerError from '../errors/AppNewerThanServerError.ts'
import AlreadyExistsError from '../errors/AlreadyExistsError.ts'
import RequestTooLargeError from '../errors/RequestTooLargeError.ts'
import RoomMembershipLockedError from '../errors/RoomMembershipLockedError.ts'
import TooManyAttachmentsError from '../errors/TooManyAttachmentsError.ts'
import TooManyRequestsError from '../errors/TooManyRequestsError.ts'
import UnauthenticatedError from '../errors/UnauthenticatedError.ts'
import UpgradeRequiredError from '../errors/UpgradeRequiredError.ts'
import UsernameTakenError from '../errors/UsernameTakenError.ts'
import InvalidThreadError from '../errors/InvalidThreadError.ts'
import PrivateThreadError from '../errors/PrivateThreadError.ts'
import ThreadClosedError from '../errors/ThreadClosedError.ts'
import TodoClosedError from '../errors/TodoClosedError.ts'
import ValidationError from '../errors/ValidationError.ts'

// A named exception missing here is answered with 400, since it is still a rule the request broke.
const getStatus = (error: AppError): ContentfulStatusCode => {
  if (error instanceof ValidationError) return 422
  if (error instanceof UnauthenticatedError) return 401
  if (error instanceof ForbiddenError) return 403
  if (error instanceof NotFoundError) return 404
  if (error instanceof HandleTakenError) return 409
  if (error instanceof EmailTakenError) return 409
  if (error instanceof RoomMembershipLockedError) return 409
  if (error instanceof AlreadyMemberError) return 409
  if (error instanceof UsernameTakenError) return 409
  if (error instanceof InvalidLinkError) return 409
  if (error instanceof CannotRemoveOwnerError) return 409
  if (error instanceof IdConflictError) return 409
  if (error instanceof EditedElsewhereError) return 409
  if (error instanceof FileNotUploadedError) return 409
  if (error instanceof FileNeverUploadedError) return 409
  if (error instanceof FileAlreadyAttachedError) return 409
  if (error instanceof FileTooLargeError) return 413
  if (error instanceof RequestTooLargeError) return 413
  if (error instanceof TooManyAttachmentsError) return 422
  if (error instanceof PollClosedError) return 409
  if (error instanceof TodoClosedError) return 409
  if (error instanceof ThreadClosedError) return 409
  if (error instanceof InvalidThreadError) return 422
  if (error instanceof PrivateThreadError) return 422
  if (error instanceof AlreadyExistsError) return 409
  if (error instanceof CannotHideAdminError) return 403
  if (error instanceof ForwardNotAllowedError) return 403
  if (error instanceof ForwardMismatchError) return 422
  if (error instanceof LastOwnerError) return 409
  if (error instanceof ManagedAccountError) return 403
  if (error instanceof InvalidCredentialsError) return 401
  if (error instanceof InviteUnavailableError) return 410
  if (error instanceof TooManyRequestsError) return 429
  if (error instanceof UpgradeRequiredError) return 426
  if (error instanceof AppNewerThanServerError) return 503
  return 400
}

/**
 * Turns any error thrown by a route into a response. Named exceptions keep their code and message. Anything else is
 * logged and answered with 500, without its details.
 */
const errorToResponse = (error: Error, c: Context) => {
  if (!(error instanceof AppError)) {
    console.error('[HTTP] Unexpected error', error)
    return c.json({ error: { code: 'internal_error', message: 'Something went wrong.' } }, 500)
  }

  if (error instanceof TooManyRequestsError) c.header('Retry-After', String(error.retryAfterSeconds))

  const issues = error instanceof ValidationError ? error.issues : undefined
  return c.json({ error: { code: error.code, message: error.message, issues } }, getStatus(error))
}

export default errorToResponse
