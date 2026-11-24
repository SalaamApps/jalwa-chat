import selectHiddenPeople from '@jalwa/client/queries/selectHiddenPeople'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// The people the person hid, and their ids to fold their messages away, kept live. Show one again with setHidden.
const useHiddenPeople = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectHiddenPeople(db))
  const hiddenUserIds = useMemo(() => new Set(data.map((row) => row.hidden_user_id)), [data])
  return { hidden: data, hiddenUserIds, isLoading, error }
}

export default useHiddenPeople
