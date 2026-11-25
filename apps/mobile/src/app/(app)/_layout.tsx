import { Stack } from 'expo-router'

import { FileUploads } from '../../attachments/useFileUploads.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import StartGate from '../../start/StartGate.tsx'
import DatabaseProvider from '../../sync/DatabaseProvider.tsx'
import { TypingProvider } from '../../typing/TypingContext.tsx'
import { VoicePlayerProvider } from '../../voice/VoicePlayerContext.tsx'
import { WorkspaceProvider } from '../../workspace/WorkspaceContext.tsx'

// Every signed-in screen reads the account's database on the phone, which this opens and keeps syncing
const SignedInLayout = () => {
  const { session } = useSession()
  if (!session) return null

  return (
    <DatabaseProvider>
      <FileUploads />
      <StartGate userId={session.userId}>
        <WorkspaceProvider userId={session.userId}>
          <TypingProvider token={session.token}>
            <VoicePlayerProvider>
              <Stack screenOptions={{ headerShown: false }} />
            </VoicePlayerProvider>
          </TypingProvider>
        </WorkspaceProvider>
      </StartGate>
    </DatabaseProvider>
  )
}

export default SignedInLayout
