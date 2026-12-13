import useWorkspaceUnread from '@jalwa/hooks/useWorkspaceUnread'
import { useEffect } from 'react'

// The tab's title counts the rooms with something unread in every workspace, as the web app sends no notifications
const useUnreadTitle = (userId: string) => {
  const { byWorkspace } = useWorkspaceUnread(userId)
  const unreadRooms = [...byWorkspace.values()].reduce((sum, unread) => sum + unread.unreadRooms, 0)

  useEffect(() => {
    document.title = unreadRooms > 0 ? `(${unreadRooms}) Jalwa` : 'Jalwa'
  }, [unreadRooms])
}

export default useUnreadTitle
