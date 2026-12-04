import { useState } from 'react'
import { StyleSheet, Text } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  messageId: string | null
  onClose: () => void
}

// Reports a message, with an optional note. It goes into the person's support conversation, or to the organisation's
// owners when the writer runs the workspace
const ReportSheet = ({ messageId, onClose }: Props) => {
  const theme = useTheme()
  const { request } = useSession()
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const [isSent, setSent] = useState(false)

  const handleClose = () => {
    setNote('')
    setSent(false)
    onClose()
  }

  const handleReport = () =>
    run(async () => {
      await request(`/messages/${messageId}/report`, { method: 'POST', body: { note: note.trim() || null } })
      setSent(true)
    })

  return (
    <Sheet visible={messageId !== null} onClose={handleClose}>
      <Text style={[styles.title, { color: theme.text }]}>Report to admins</Text>
      {isSent ? (
        <>
          <Text style={[styles.text, { color: theme.textMuted }]}>
            Thanks. Your report has been sent. If the admins reply, you&apos;ll see it under Support.
          </Text>
          <Button label='Done' onPress={handleClose} />
        </>
      ) : (
        <>
          <Text style={[styles.text, { color: theme.textMuted }]}>
            The workspace&apos;s admins see your report. If one of them wrote the message, the organisation&apos;s
            owners see it instead. The person who wrote it isn&apos;t told.
          </Text>
          <TextField
            testID='report-note'
            label="What's wrong with it? (optional)"
            value={note}
            multiline
            onChangeText={setNote}
          />
          <ErrorText message={error} />
          <Button testID='report-send' label='Send report' busy={busy} onPress={() => void handleReport()} />
        </>
      )}
    </Sheet>
  )
}

export default ReportSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingTop: 6 },
  text: { fontSize: 15, paddingHorizontal: 8 },
})
