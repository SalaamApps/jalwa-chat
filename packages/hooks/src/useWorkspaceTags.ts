import { useMemo } from 'react'

import useTagSuggestions from './useTagSuggestions.ts'

/**
 * Every tag used in the workspace's recent messages, A to Z, kept live, for the search screen to list. The same tags
 * typing a # suggests, so the shortcut there on how far back it looks applies here too.
 */
const useWorkspaceTags = (workspaceId: string) => {
  const tags = useTagSuggestions(workspaceId, '')
  return useMemo(
    () => [...tags].sort((first, second) => first.localeCompare(second, undefined, { sensitivity: 'base' })),
    [tags],
  )
}

export default useWorkspaceTags
