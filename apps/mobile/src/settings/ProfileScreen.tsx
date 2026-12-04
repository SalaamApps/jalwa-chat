import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import useAction from '../api/useAction.ts'
import { type Me, useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const ROLE_WORDS: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member', guest: 'Guest' }

const Profile = ({ me }: { me: Me }) => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { request, reloadMe } = useSession()
  const { workspaces } = useWorkspace()
  const { isManaged, isLoading: isLoadingManaged } = useIsManagedAccount(me.user.id)
  // A managed account's organisation sets its name and title, and it signs in with its slip, with no email to change
  const isOwnAccount = !isManaged && !isLoadingManaged
  const [name, setName] = useState(me.user.name ?? '')
  const [preferredName, setPreferredName] = useState(me.user.preferred_name ?? '')
  const [title, setTitle] = useState(me.user.title ?? '')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const profile = useAction()
  const emailChange = useAction()

  const handleSave = () =>
    profile.run(async () => {
      await request('/me/profile', {
        method: 'PUT',
        body: { name: name.trim(), preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      await reloadMe()
    })

  const handleSendCode = () =>
    emailChange.run(async () => {
      await request('/me/email/code', { method: 'POST', body: { email: email.trim() } })
      setCodeSentTo(email.trim())
    })

  const handleChangeEmail = () =>
    emailChange.run(async () => {
      await request('/me/email', { method: 'PUT', body: { email: codeSentTo, code: code.trim() } })
      await reloadMe()
      setCodeSentTo(null)
      setEmail('')
      setCode('')
    })

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenBar testID='profile-back' title='Profile and email' onBack={router.back} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps='handled'
      >
        <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
          Profile
        </Text>
        {isOwnAccount ? (
          <>
            <TextField testID='profile-name' label='Name' value={name} onChangeText={setName} autoComplete='name' />
            <TextField
              testID='profile-preferred-name'
              label='Name you go by'
              hint='Shown in place of your name, if you like.'
              value={preferredName}
              onChangeText={setPreferredName}
            />
            <TextField
              testID='profile-title'
              label='Title'
              hint='Such as Head of Science.'
              value={title}
              onChangeText={setTitle}
            />
            <ErrorText message={profile.error} />
            <Button
              testID='profile-save'
              label='Save'
              busy={profile.busy}
              disabled={!name.trim()}
              onPress={() => void handleSave()}
            />
          </>
        ) : (
          <View style={styles.managed}>
            <Text style={{ color: theme.text, fontSize: 17 }}>
              {me.user.name}
              {me.user.preferred_name ? `, goes by ${me.user.preferred_name}` : ''}
              {me.user.title ? `, ${me.user.title}` : ''}
            </Text>
            {isManaged && (
              <Text style={{ color: theme.textMuted }}>
                Your organisation manages this account, so it sets your name and title.
              </Text>
            )}
          </View>
        )}

        {isOwnAccount && (
          <>
            <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
              Email
            </Text>
            <Text style={{ color: theme.text }}>You sign in with {me.user.email ?? 'no email'}.</Text>
            {codeSentTo ? (
              <>
                <TextField
                  testID='profile-email-code'
                  label={`The code sent to ${codeSentTo}`}
                  value={code}
                  keyboardType='number-pad'
                  autoComplete='one-time-code'
                  onChangeText={setCode}
                />
                <ErrorText message={emailChange.error} />
                <Button
                  label='Change email'
                  busy={emailChange.busy}
                  disabled={!code.trim() || emailChange.waiting}
                  onPress={() => void handleChangeEmail()}
                />
                <Button
                  label='Use a different email'
                  variant='plain'
                  onPress={() => {
                    setCodeSentTo(null)
                    setCode('')
                  }}
                />
              </>
            ) : (
              <>
                <TextField
                  testID='profile-email'
                  label='New email'
                  value={email}
                  keyboardType='email-address'
                  autoCapitalize='none'
                  autoComplete='email'
                  onChangeText={setEmail}
                />
                <ErrorText message={emailChange.error} />
                <Button
                  label='Send a code'
                  busy={emailChange.busy}
                  disabled={!email.trim() || emailChange.waiting}
                  onPress={() => void handleSendCode()}
                />
              </>
            )}
          </>
        )}

        <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
          Your workspaces
        </Text>
        {workspaces.map((each) => (
          <View key={each.id} style={styles.workspace}>
            <Text style={{ color: theme.text, fontSize: 16 }}>{each.name}</Text>
            <Text style={{ color: theme.textMuted }}>
              {each.organisationName} · {ROLE_WORDS[each.role] ?? each.role}
            </Text>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/**
 * Your profile: name, the name you go by and your title, which a managed account's organisation sets instead; your
 * email, changed with a code sent to the new one; and the workspaces you're in, with your role in each. It waits for
 * the account, as its fields start from it and saving would blank what they didn't show.
 */
const ProfileScreen = () => {
  const { me } = useSession()
  return me ? <Profile key={me.user.id} me={me} /> : null
}

export default ProfileScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
  section: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 12 },
  managed: { gap: 4 },
  workspace: { gap: 2, paddingVertical: 4 },
})
