import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import useRequest from '../components/useRequest.ts'
import messageOf from '../components/messageOf.ts'

type UseOlderPages = {
  // The first page's address, with any filter already in its query
  path: string
  // The response field the items come in, such as `entries`
  field: string
  pageSize: number
}

/**
 * A backend list newest first, as the archive and the activity log give it: the first page on open, then each older
 * page after the last item's id. The caller keys its component by the filter, so a new filter starts again.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the items it expects
const useOlderPages = <Item extends { id: string }>({ path, field, pageSize }: UseOlderPages) => {
  const { data, error } = useRequest<Record<string, Item[]>>(path)
  const [older, setOlder] = useState<Item[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const firstPage = data?.[field] ?? []
  const items = [...firstPage, ...older]

  const showOlder = async () => {
    const lastId = items.at(-1)?.id
    if (!lastId) return

    setLoading(true)
    try {
      const page = await request<Record<string, Item[]>>(`${path}${path.includes('?') ? '&' : '?'}beforeId=${lastId}`)
      const pageItems = page[field] ?? []
      setOlder((current) => [...current, ...pageItems])
      setHasMore(pageItems.length === pageSize)
    } catch (caught) {
      toast.error(messageOf(caught))
    } finally {
      setLoading(false)
    }
  }

  return {
    items: data ? items : null,
    error,
    loading,
    canShowOlder: hasMore && firstPage.length === pageSize,
    showOlder,
  }
}

export default useOlderPages
