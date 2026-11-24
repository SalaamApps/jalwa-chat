import { Controller, useForm } from 'react-hook-form'
import { StyleSheet, View } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FormScreen from '../components/FormScreen.tsx'
import TextField from '../components/TextField.tsx'

// Asked before anything else when someone's account has no name yet, since everyone sees it beside their messages
const NameScreen = () => {
  const { request, reloadMe } = useSession()
  const { control, handleSubmit } = useForm({ defaultValues: { name: '', preferredName: '' } })
  const { run, fail, busy, error } = useAction()

  const handleSave = handleSubmit(
    ({ name, preferredName }) =>
      run(async () => {
        await request('/me/profile', {
          method: 'PUT',
          body: { name: name.trim(), preferredName: preferredName.trim() || null },
        })
        await reloadMe()
      }),
    () => {
      fail('Type your name.')
    },
  )

  return (
    <FormScreen titleTestID='name-title' title="What's your name?" lede='People see it beside your messages.'>
      <View style={styles.form}>
        <Controller
          control={control}
          name='name'
          rules={{ validate: (value) => value.trim() !== '' }}
          render={({ field }) => (
            <TextField
              testID='name-full'
              label='Full name'
              value={field.value}
              autoComplete='name'
              textContentType='name'
              autoFocus
              onChangeText={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
        <Controller
          control={control}
          name='preferredName'
          render={({ field }) => (
            <TextField
              testID='name-preferred'
              label='Preferred name'
              hint='Optional. Shown instead of your full name, such as Sam for Samira.'
              value={field.value}
              textContentType='nickname'
              returnKeyType='done'
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => void handleSave()}
            />
          )}
        />
        <ErrorText message={error} />
        <Button testID='name-save' label='Continue' busy={busy} onPress={() => void handleSave()} />
      </View>
    </FormScreen>
  )
}

export default NameScreen

const styles = StyleSheet.create({
  form: { gap: 16 },
})
