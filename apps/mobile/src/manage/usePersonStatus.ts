import { type MemberDevices } from '@jalwa/client/memberDevices'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

// The phones someone is signed in on, for their page in People, read again each time it comes into view
const usePersonStatus = (workspaceId: string, userId: string) => {
  const { request } = useSession()
  const [status, setStatus] = useState<MemberDevices | null>(null)

  useFocusEffect(
    useCallback(() => {
      let isCurrent = true
      request<MemberDevices>(`/workspaces/${workspaceId}/members/${userId}/devices`).then(
        (loaded) => {
          if (isCurrent) setStatus(loaded)
        },
        // The header still says whether they get messages, from the people list
        () => undefined,
      )
      return () => {
        isCurrent = false
      }
    }, [request, workspaceId, userId]),
  )

  return status
}

export default usePersonStatus
