import { Stack } from 'expo-router'

import { FileUploads } from '../../attachments/useFileUploads.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import PendingStepGate from '../../start/PendingStepGate.tsx'
import StartGate from '../../start/StartGate.tsx'
import LockGate from '../../lock/LockGate.tsx'
import DatabaseProvider from '../../sync/DatabaseProvider.tsx'
import MarkReceived from '../../sync/MarkReceived.tsx'
import { TypingProvider } from '../../typing/TypingContext.tsx'
import { AppUpdateProvider } from '../../updates/AppUpdateContext.tsx'
import { VoicePlayerProvider } from '../../voice/VoicePlayerContext.tsx'
import { VoiceRecorderProvider } from '../../voice/VoiceRecorderContext.tsx'
import { WorkspaceProvider } from '../../workspace/WorkspaceContext.tsx'

// Every signed-in screen reads the account's database on the phone, which this opens and keeps syncing
const SignedInLayout = () => {
  const { session } = useSession()
  if (!session) return null

  return (
    <LockGate>
      <PendingStepGate userId={session.userId}>
        {/* A new one for each account, so no screen ever sees one account with the other's database */}
        <DatabaseProvider key={session.userId}>
          <FileUploads />
          <MarkReceived userId={session.userId} />
          <StartGate userId={session.userId}>
            <WorkspaceProvider userId={session.userId}>
              <TypingProvider token={session.token}>
                <VoicePlayerProvider>
                  <VoiceRecorderProvider>
                    <AppUpdateProvider>
                      <Stack screenOptions={{ headerShown: false }} />
                    </AppUpdateProvider>
                  </VoiceRecorderProvider>
                </VoicePlayerProvider>
              </TypingProvider>
            </WorkspaceProvider>
          </StartGate>
        </DatabaseProvider>
      </PendingStepGate>
    </LockGate>
  )
}

export default SignedInLayout
