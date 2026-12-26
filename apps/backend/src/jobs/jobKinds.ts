import type { JobKind } from './JobKind.ts'
import bulkChangeJob from './kinds/bulkChangeJob.ts'
import cleanUpJob from './kinds/cleanUpJob.ts'
import deleteDueAccountsJob from './kinds/deleteDueAccountsJob.ts'
import deleteDueRoomsJob from './kinds/deleteDueRoomsJob.ts'
import endGuestsJob from './kinds/endGuestsJob.ts'
import expireArchiveJob from './kinds/expireArchiveJob.ts'
import expireRoomOpensJob from './kinds/expireRoomOpensJob.ts'
import importMembersJob from './kinds/importMembersJob.ts'
import moveMembersToPeriodJob from './kinds/moveMembersToPeriodJob.ts'
import projectRoomReceiptsJob from './kinds/projectRoomReceiptsJob.ts'
import pushMessageJob from './kinds/pushMessageJob.ts'
import remindImportantJob from './kinds/remindImportantJob.ts'
import remindCalendarEventJob from './kinds/remindCalendarEventJob.ts'
import remindSavedMessageJob from './kinds/remindSavedMessageJob.ts'
import nudgeJob from './kinds/nudgeJob.ts'
import remindPollVoteJob from './kinds/remindPollVoteJob.ts'
import remindTodoDueJob from './kinds/remindTodoDueJob.ts'
import refreshLabelCopiesJob from './kinds/refreshLabelCopiesJob.ts'
import refreshRoleHoldersJob from './kinds/refreshRoleHoldersJob.ts'
import repairJob from './kinds/repairJob.ts'
import removeExpiredMessagesJob from './kinds/removeExpiredMessagesJob.ts'
import removeRoomContentJob from './kinds/removeRoomContentJob.ts'
import sendDigestsJob from './kinds/sendDigestsJob.ts'
import sendEmailJob from './kinds/sendEmailJob.ts'
import sendScheduledMessageJob from './kinds/sendScheduledMessageJob.ts'

// Every kind of job, by name. A job whose kind is missing here fails, so a kind is never removed while jobs of it
// may still be waiting.
const JOB_KINDS = new Map<string, JobKind>(
  [
    sendEmailJob,
    projectRoomReceiptsJob,
    cleanUpJob,
    endGuestsJob,
    moveMembersToPeriodJob,
    refreshLabelCopiesJob,
    sendScheduledMessageJob,
    removeExpiredMessagesJob,
    deleteDueRoomsJob,
    deleteDueAccountsJob,
    removeRoomContentJob,
    expireArchiveJob,
    pushMessageJob,
    remindImportantJob,
    remindTodoDueJob,
    remindSavedMessageJob,
    remindCalendarEventJob,
    remindPollVoteJob,
    nudgeJob,
    sendDigestsJob,
    importMembersJob,
    bulkChangeJob,
    expireRoomOpensJob,
    repairJob,
    refreshRoleHoldersJob,
  ].map((kind) => [kind.name, kind]),
)

export default JOB_KINDS
