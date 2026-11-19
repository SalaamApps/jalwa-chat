import { useQuery } from '@powersync/react'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Input } from '../../components/inputs.tsx'
import useAction from '../../components/useAction.ts'

type ProfileValues = { name: string; preferredName: string; title: string }

// The name, preferred name and title others see beside the person's messages
const ProfileForm = () => {
  const { me, reloadMe } = useSession()
  const { register, handleSubmit } = useForm<ProfileValues>({
    values: { name: me?.user.name ?? '', preferredName: me?.user.preferred_name ?? '', title: me?.user.title ?? '' },
  })
  const { run, busy, error } = useAction()
  // A managed account's organisation sets its name, and the backend refuses a change from the account itself
  const { data: managedRows } = useQuery<{ id: string }>(
    'SELECT id FROM organisation_member WHERE user_id = ? AND managed = 1',
    [me?.user.id ?? ''],
  )

  const handleSave = handleSubmit(({ name, preferredName, title }) =>
    run(async () => {
      await request('/me/profile', {
        method: 'PUT',
        body: { name, preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      await reloadMe()
    }),
  )

  if (managedRows.length > 0) {
    return (
      <div className='flex max-w-md flex-col gap-1'>
        <p>
          {me?.user.name}
          {me?.user.preferred_name && <span className='text-zinc-600'>, goes by {me.user.preferred_name}</span>}
          {me?.user.title && <span className='text-zinc-600'>, {me.user.title}</span>}
        </p>
        <p className='text-xs text-zinc-600'>Your organisation manages this account, so it sets your name and title.</p>
      </div>
    )
  }

  return (
    <form className='flex max-w-md flex-col gap-3' onSubmit={handleSave}>
      <Field label='Full name'>
        <Input required autoComplete='name' {...register('name')} />
      </Field>
      <div className='grid grid-cols-2 gap-3'>
        <Field label='Preferred name' hint='Shown instead of your full name.'>
          <Input {...register('preferredName')} />
        </Field>
        <Field label='Title'>
          <Input {...register('title')} />
        </Field>
      </div>
      <ErrorText error={error} />
      <div>
        <Button type='submit' variant='primary' busy={busy}>
          Save profile
        </Button>
      </div>
    </form>
  )
}

export default ProfileForm
