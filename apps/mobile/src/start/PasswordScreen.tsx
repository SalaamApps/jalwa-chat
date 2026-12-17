import { PASSWORD_MIN_LENGTH } from '@jalwa/shared/limits'
import { type ComponentRef, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { StyleSheet, type TextInput, View } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FormScreen from '../components/FormScreen.tsx'
import TextField from '../components/TextField.tsx'

/**
 * Before anything else, someone signed in with the password on a sign-in slip chooses their own, as the admin who
 * printed the slip knows that one.
 */
const PasswordScreen = () => {
  // Outside the database, and nothing waits to upload: the backend refuses syncing until the step is taken
  const { request, reloadMe, signOut } = useSession()
  const repeatField = useRef<ComponentRef<typeof TextInput>>(null)
  const { control, handleSubmit } = useForm({ defaultValues: { password: '', repeated: '' } })
  const { run, fail, busy, error } = useAction()

  const handleSave = handleSubmit(({ password, repeated }) => {
    if (password.length < PASSWORD_MIN_LENGTH) {
      fail(`Use at least ${String(PASSWORD_MIN_LENGTH)} characters.`)
      return
    }
    if (password !== repeated) {
      fail('The two passwords are not the same.')
      return
    }
    return run(async () => {
      await request('/me/password', { method: 'PUT', body: { password } })
      await reloadMe()
    })
  })

  return (
    <FormScreen
      titleTestID='password-title'
      title='Choose your password'
      lede='You signed in with the password on your sign-in slip. Choose your own to use from now on.'
    >
      <View style={styles.form}>
        <Controller
          control={control}
          name='password'
          render={({ field }) => (
            <TextField
              testID='password-new'
              label='New password'
              hint={`At least ${String(PASSWORD_MIN_LENGTH)} characters.`}
              value={field.value}
              secureTextEntry
              autoComplete='new-password'
              textContentType='newPassword'
              autoFocus
              returnKeyType='next'
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => repeatField.current?.focus()}
            />
          )}
        />
        <Controller
          control={control}
          name='repeated'
          render={({ field }) => (
            <TextField
              ref={repeatField}
              testID='password-repeat'
              label='Type it again'
              value={field.value}
              secureTextEntry
              autoComplete='new-password'
              textContentType='newPassword'
              returnKeyType='done'
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => void handleSave()}
            />
          )}
        />
        <ErrorText message={error} />
        <Button testID='password-save' label='Save password' busy={busy} onPress={() => void handleSave()} />
        <Button testID='password-sign-out' label='Sign out' variant='plain' onPress={() => void signOut()} />
      </View>
    </FormScreen>
  )
}

export default PasswordScreen

const styles = StyleSheet.create({
  form: { gap: 16 },
})
