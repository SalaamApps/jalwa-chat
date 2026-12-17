import { useState } from 'react'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'

type Props = {
  testID: string
  // Where the code is asked for, at `${path}/code`, and the address set once it is typed in
  path: '/me/email' | '/me/digest-email'
  confirmLabel: string
  onDone: () => Promise<void>
}

/** A new address, which takes effect once the code sent to it is typed in. */
const EmailCodeForm = ({ testID, path, confirmLabel, onDone }: Props) => {
  const { request } = useSession()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const action = useAction()

  const handleSendCode = () =>
    action.run(async () => {
      await request(`${path}/code`, { method: 'POST', body: { email: email.trim() } })
      setCodeSentTo(email.trim())
    })

  const handleConfirm = () =>
    action.run(async () => {
      await request(path, { method: 'PUT', body: { email: codeSentTo, code: code.trim() } })
      await onDone()
      setCodeSentTo(null)
      setEmail('')
      setCode('')
    })

  if (codeSentTo) {
    return (
      <>
        <TextField
          testID={`${testID}-code`}
          label={`The code sent to ${codeSentTo}`}
          value={code}
          keyboardType='number-pad'
          autoComplete='one-time-code'
          onChangeText={setCode}
        />
        <ErrorText message={action.error} />
        <Button
          testID={`${testID}-confirm`}
          label={confirmLabel}
          busy={action.busy}
          disabled={!code.trim() || action.waiting}
          onPress={() => void handleConfirm()}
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
    )
  }
  return (
    <>
      <TextField
        testID={testID}
        label='New email'
        value={email}
        keyboardType='email-address'
        autoCapitalize='none'
        autoComplete='email'
        onChangeText={setEmail}
      />
      <ErrorText message={action.error} />
      <Button
        testID={`${testID}-send`}
        label='Send a code'
        busy={action.busy}
        disabled={!email.trim() || action.waiting}
        onPress={() => void handleSendCode()}
      />
    </>
  )
}

export default EmailCodeForm
