import { tagsAToZ } from '@jalwa/client/queries/selectTaggedMessages'
import { useMemo } from 'react'

import useTagSuggestions from './useTagSuggestions.ts'

/**
 * Every tag used in the workspace's recent messages, A to Z, kept live, for the search screen to list. The same tags
 * typing a # suggests, so the shortcut there on how far back it looks applies here too. Reads nothing while not shown,
 * as the query reads every tagged message again on each change.
 */
const useWorkspaceTags = (workspaceId: string, { isShown }: { isShown: boolean }) => {
  const tags = useTagSuggestions(workspaceId, isShown ? '' : null)
  return useMemo(() => tagsAToZ(tags), [tags])
}

export default useWorkspaceTags
