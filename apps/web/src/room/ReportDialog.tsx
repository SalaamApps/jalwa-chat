import { useState } from 'react'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { FieldError } from '../components/ui/field.tsx'
import { Label } from '../components/ui/label.tsx'
import { Textarea } from '../components/ui/textarea.tsx'
import messageOf from '../components/messageOf.ts'

type Props = {
  messageId: string
  onClose: () => void
}

// Reports a message, with an optional note. It goes into the person's support conversation, or to the organisation's
// owners when the writer runs the workspace
const ReportDialog = ({ messageId, onClose }: Props) => {
  const [note, setNote] = useState('')
  const [isSent, setSent] = useState(false)
  const [isSending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleReport = async () => {
    setSending(true)
    try {
      await request(`/messages/${messageId}/report`, { method: 'POST', body: { note: note.trim() || null } })
      setSent(true)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Report to admins</DialogTitle>
          <DialogDescription>
            {isSent
              ? 'Thanks. Your report has been sent. If the admins reply, you’ll see it in your support conversation.'
              : 'The workspace’s admins see your report. If one of them wrote the message, the organisation’s owners see it instead. The person who wrote it isn’t told.'}
          </DialogDescription>
        </DialogHeader>
        {!isSent && (
          <div className='flex flex-col gap-2'>
            <Label htmlFor='report-note'>What’s wrong with it? (optional)</Label>
            <Textarea
              id='report-note'
              rows={3}
              value={note}
              onChange={(event) => {
                setNote(event.target.value)
              }}
            />
            {error && <FieldError>{error}</FieldError>}
          </div>
        )}
        <DialogFooter>
          {isSent ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant='outline' onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={isSending} onClick={() => void handleReport()}>
                Send report
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ReportDialog
