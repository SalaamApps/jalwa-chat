import ApiError from '../api/ApiError.ts'

/**
 * Whether an error means the backend ended the session, so the phone should sign out. Only the backend saying so
 * counts: being offline, a timeout, a server error or a wrong password never signs anyone out, since a phone may be
 * offline for months and still has to work.
 */
const endsSession = (error: unknown): boolean => error instanceof ApiError && error.code === 'unauthenticated'

export default endsSession
