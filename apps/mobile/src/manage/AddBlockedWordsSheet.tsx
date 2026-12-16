import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { blockedWordsOf } from '@jalwa/client/organisationSettings'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  visible: boolean
  busy: boolean
  error: string | null
  onAdd: (words: string[]) => Promise<boolean>
  onClose: () => void
}

// Words to add to the organisation's blocked words, several at once
const AddBlockedWordsSheet = ({ visible, busy, error, onAdd, onClose }: Props) => {
  const theme = useTheme()
  const [text, setText] = useState('')
  const words = blockedWordsOf(text)

  const handleAdd = async () => {
    const isAdded = await onAdd(words)
    if (!isAdded) return

    setText('')
    onClose()
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text style={[styles.title, { color: theme.text }]}>Block words</Text>
        <TextField
          testID='blocked-words-field'
          label='Words'
          hint='One word each, separated by spaces or commas.'
          value={text}
          autoCapitalize='none'
          autoCorrect={false}
          onChangeText={setText}
        />
        <ErrorText message={error} />
        <Button
          testID='blocked-words-add'
          label={words.length > 1 ? `Block ${words.length} words` : 'Block the word'}
          busy={busy}
          disabled={words.length === 0}
          onPress={() => void handleAdd()}
        />
      </View>
    </Sheet>
  )
}

export default AddBlockedWordsSheet

const styles = StyleSheet.create({
  form: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '700' },
})
