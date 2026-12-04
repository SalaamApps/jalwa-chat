import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text } from 'react-native'

import FormPage from './FormPage.tsx'
import useIsWaitOver from './useIsWaitOver.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

/**
 * Makes a workspace in the open one's organisation, or renames the one in `workspaceId`. For owners, who run every
 * workspace. A new one opens once it reaches the phone.
 */
const WorkspaceScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { workspaceId } = useLocalSearchParams<{ workspaceId?: string }>()
  const { request, reloadMe } = useSession()
  const { workspace: current, workspaces, setWorkspaceId } = useWorkspace()
  const [name, setName] = useState(workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? '')
  const [createdId, setCreatedId] = useState<string | null>(null)
  const { run, busy, error } = useAction()
  const isWaitOver = useIsWaitOver(createdId)
  const hasSynced = workspaces.some((workspace) => workspace.id === createdId)

  useEffect(() => {
    if (!createdId || !hasSynced) return
    setWorkspaceId(createdId)
    router.dismissTo('/')
  }, [createdId, hasSynced, setWorkspaceId, router])

  // Names come from /me, so it's asked again to show the new one
  const handleCreate = () =>
    run(async () => {
      const { workspace } = await request<{ workspace: { id: string } }>(
        `/organisations/${current.organisationId}/workspaces`,
        {
          method: 'POST',
          body: { name: name.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        },
      )
      setCreatedId(workspace.id)
      await reloadMe()
    })

  const handleRename = () =>
    run(async () => {
      await request(`/workspaces/${workspaceId}`, { method: 'PATCH', body: { name: name.trim() } })
      await reloadMe()
      router.back()
    })

  if (workspaceId) {
    return (
      <FormPage
        testID='workspace'
        title='Rename workspace'
        lede='Other people see the new name the next time they open Jalwa.'
      >
        <TextField testID='workspace-name' label='Name' value={name} onChangeText={setName} />
        <ErrorText message={error} />
        <Button
          testID='workspace-save'
          label='Save'
          busy={busy}
          disabled={!name.trim()}
          onPress={() => void handleRename()}
        />
      </FormPage>
    )
  }

  return (
    <FormPage
      testID='workspace'
      title='New workspace'
      lede={`A part of ${current.organisationName} with its own people and rooms, such as a site or a branch. Only the owners are in it until you invite people.`}
    >
      <TextField testID='workspace-name' label='Name' value={name} onChangeText={setName} />
      <ErrorText message={error} />
      {isWaitOver && !hasSynced ? (
        <>
          <Text style={{ color: theme.textMuted }}>
            The workspace is made. It shows in your workspaces once your phone is back online.
          </Text>
          <Button testID='workspace-done' label='Done' onPress={router.back} />
        </>
      ) : (
        <Button
          testID='workspace-create'
          label={createdId ? 'Opening the workspace…' : 'Create workspace'}
          busy={busy || createdId !== null}
          disabled={!name.trim()}
          onPress={() => void handleCreate()}
        />
      )}
    </FormPage>
  )
}

export default WorkspaceScreen
