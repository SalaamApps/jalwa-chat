import { Stack, useRouter } from 'expo-router'

import AddAccount from '../../auth/AddAccount.tsx'

const AddAccountScreen = () => {
  const router = useRouter()

  return (
    <>
      <Stack.Screen options={{ presentation: 'modal' }} />
      <AddAccount onCancel={router.back} />
    </>
  )
}

export default AddAccountScreen
