import { StyleSheet, Text, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

type Props = {
  // Where it is from, such as the room and who sent it
  meta: string
  // A time at the top right: red once it has gone by, grey when nothing waits on it
  when?: string | null
  tone?: 'due' | 'late' | 'quiet'
  text: string
  // A line under the text, such as how far a task is
  status?: string | null
}

type Tone = NonNullable<Props['tone']>

// Grey when nothing waits on it, red once its time has gone by
export const toneOf = (isWaiting: boolean, time: Date | null, now: Date): Tone => {
  if (!isWaiting) return 'quiet'
  return time && time <= now ? 'late' : 'due'
}

// The body of a row in the Tasks, Reminders and Saved tabs: where from and when, the message, then where it is at
const ListItem = ({ meta, when, tone = 'due', text, status }: Props) => {
  const theme = useTheme()
  const whenColor = { due: theme.accent, late: theme.danger, quiet: theme.textMuted }[tone]

  return (
    <View style={[styles.row, { borderBottomColor: theme.line }]}>
      <View style={styles.top}>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          {meta}
        </Text>
        {when && <Text style={[styles.when, { color: whenColor }]}>{when}</Text>}
      </View>
      <Text style={[styles.text, { color: theme.text }]} numberOfLines={2}>
        {text}
      </Text>
      {status && <Text style={[styles.status, { color: theme.textMuted }]}>{status}</Text>}
    </View>
  )
}

export default ListItem

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { flex: 1, fontSize: 13 },
  when: { fontSize: 13, fontWeight: '600' },
  text: { fontSize: 16 },
  status: { fontSize: 13 },
})
