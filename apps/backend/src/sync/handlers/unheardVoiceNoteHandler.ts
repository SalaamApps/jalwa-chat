import type { TableHandler } from '../UploadContext.ts'

// A device only takes away its own person's waiting notes, as they play them. The server alone adds them
const unheardVoiceNoteHandler: TableHandler = {
  delete: async ({ trx, actor }, entry) => {
    await trx
      .deleteFrom('sync.unheard_voice_note')
      .where('id', '=', entry.id)
      .where('user_id', '=', actor.userId)
      .execute()
  },
}

export default unheardVoiceNoteHandler
