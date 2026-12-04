import { type ComponentRef, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { StyleSheet, type TextInput, View } from 'react-native'

import handleFrom from './handleFrom.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'

type Props = {
  onCancel: () => void
}

// Starts an organisation with its first workspace, with the person as its owner
const CreateOrganisation = ({ onCancel }: Props) => {
  const { request } = useSession()
  const { control, handleSubmit, setValue, getFieldState } = useForm({
    defaultValues: { name: '', handle: '', workspaceName: '' },
  })
  const { run, fail, busy, error } = useAction()
  // The handle fills itself in, so Next on the name goes straight to the workspace
  const workspaceField = useRef<ComponentRef<typeof TextInput>>(null)

  const handleCreate = handleSubmit(
    ({ name, handle, workspaceName }) =>
      run(async () => {
        await request('/organisations', {
          method: 'POST',
          body: {
            name: name.trim(),
            handle: handle.trim(),
            workspace: { name: workspaceName.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
          },
        })
        // The new membership syncs, and the gate moves on to the app by itself
      }),
    () => {
      fail("Type your organisation's name, its handle and a name for its first workspace.")
    },
  )

  return (
    <View style={styles.form}>
      <Controller
        control={control}
        name='name'
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field }) => (
          <TextField
            testID='organisation-name'
            label='Organisation'
            hint='The name of your team, club, school or business.'
            value={field.value}
            autoCapitalize='words'
            returnKeyType='next'
            submitBehavior='submit'
            onSubmitEditing={() => workspaceField.current?.focus()}
            onChangeText={(text) => {
              field.onChange(text)
              // Suggest a handle until the person types their own
              if (!getFieldState('handle').isDirty) setValue('handle', handleFrom(text))
            }}
            onBlur={field.onBlur}
          />
        )}
      />
      <Controller
        control={control}
        name='handle'
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field }) => (
          <TextField
            testID='organisation-handle'
            label='Handle'
            hint='Lowercase letters, numbers and dashes. People with a sign-in slip type it to sign in.'
            value={field.value}
            autoCapitalize='none'
            autoCorrect={false}
            onChangeText={(text) => {
              setValue('handle', text, { shouldDirty: true })
            }}
            onBlur={field.onBlur}
          />
        )}
      />
      <Controller
        control={control}
        name='workspaceName'
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field }) => (
          <TextField
            ref={workspaceField}
            testID='organisation-workspace'
            label='First workspace'
            hint='A part of your organisation with its own rooms, such as a site or a branch. You can add more later.'
            value={field.value}
            autoCapitalize='words'
            returnKeyType='done'
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            onSubmitEditing={() => void handleCreate()}
          />
        )}
      />
      <ErrorText message={error} />
      <Button
        testID='organisation-create'
        label='Create organisation'
        busy={busy}
        onPress={() => void handleCreate()}
      />
      <Button label='Cancel' variant='plain' disabled={busy} onPress={onCancel} />
    </View>
  )
}

export default CreateOrganisation

const styles = StyleSheet.create({
  form: { gap: 16 },
})
