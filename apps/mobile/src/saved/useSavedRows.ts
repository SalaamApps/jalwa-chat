import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import { useCallback, useMemo, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import useClock from '../components/useClock.ts'
import useUndo from '../components/useUndo.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

/**
 * What the Reminders and Saved tabs share: the saved messages, the names to show them with, the time, the one whose reminder is being changed, and Undo.
 */
const useSavedRows = () => {
  const { session } = useSession()
  const { workspace, workspaces } = useWorkspace()
  const { nameOf } = usePeopleNames(workspace.id)
  const { savedSort } = usePreferences()
  const { saved, isLoading } = useSavedMessages({ sort: savedSort })
  const [changing, setChanging] = useState<SavedMessageRow | null>(null)
  const { offerUndo, undoBar } = useUndo()

  const now = useClock(useMemo(() => saved.map((row) => (row.completed_at ? null : row.remind_at)), [saved]))

  const workspaceNameOf = useCallback(
    (workspaceId: string) => workspaces.find((each) => each.id === workspaceId)?.name ?? 'Another workspace',
    [workspaces],
  )
  // Rows draw from these besides their item
  const extraData = useMemo(() => ({ nameOf, now, workspaceNameOf }), [nameOf, now, workspaceNameOf])
  const onChangeReminder = useCallback((row: SavedMessageRow) => {
    setChanging(row)
  }, [])

  return {
    saved,
    isLoading,
    now,
    extraData,
    // Props each SavedRow takes besides its message
    rowProps: {
      userId: session?.userId ?? '',
      workspaceId: workspace.id,
      nameOf,
      workspaceNameOf,
      now,
      onChangeReminder,
      offerUndo,
    },
    undoBar,
    changing: changing && (saved.find((row) => row.id === changing.id) ?? null),
    stopChanging: () => {
      setChanging(null)
    },
  }
}

export default useSavedRows
