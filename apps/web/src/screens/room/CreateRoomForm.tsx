import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Input, Select } from '../../components/inputs.tsx'
import useAction from '../../components/useAction.ts'
import { useNavigation } from '../NavigationContext.tsx'

type Props = {
  onDone: (roomId: string | null) => void
}

type RoomForm = { name: string; audience: RoomAudience; postPermission: RoomPostPermission }

const CreateRoomForm = ({ onDone }: Props) => {
  const { workspace } = useNavigation()
  const { register, handleSubmit } = useForm<RoomForm>({
    defaultValues: { audience: RoomAudience.selected, postPermission: RoomPostPermission.everyone },
  })
  const { run, busy, error } = useAction()

  const handleCreate = handleSubmit((values) =>
    run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/rooms`, {
        method: 'POST',
        body: values,
      })
      onDone(room.id)
    }),
  )

  return (
    <form className='flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-3' onSubmit={handleCreate}>
      <Field label='Room name'>
        <Input required autoFocus {...register('name')} />
      </Field>
      <Field label='Who is in it'>
        <Select {...register('audience')}>
          <option value={RoomAudience.selected}>People you add</option>
          <option value={RoomAudience.workspace}>Everyone in the workspace</option>
        </Select>
      </Field>
      <Field label='Who can post'>
        <Select {...register('postPermission')}>
          <option value={RoomPostPermission.everyone}>Everyone in it</option>
          <option value={RoomPostPermission.admins}>Room admins only</option>
        </Select>
      </Field>
      <ErrorText error={error} />
      <div className='flex gap-2'>
        <Button type='submit' variant='primary' busy={busy}>
          Create room
        </Button>
        <Button
          variant='ghost'
          onClick={() => {
            onDone(null)
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

export default CreateRoomForm
