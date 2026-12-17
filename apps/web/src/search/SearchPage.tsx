import useWorkspaceTags from '@jalwa/hooks/useWorkspaceTags'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import {
  filterLabelOf,
  filtersOn,
  HAS_LABELS,
  NO_FILTERS,
  ONLY_LABELS,
  type SearchFilter,
  type SearchFilters,
  type SearchNames,
} from '@jalwa/client/searchFilters'
import searchItemsOf, { countTextOf, KIND_LABELS, kindsFrom, type SearchKind } from '@jalwa/client/searchItemsOf'
import suggestionsOf from '@jalwa/client/suggestionsOf'
import taskSummaryOf from '@jalwa/client/taskSummaryOf'
import useHiddenPeople from '@jalwa/hooks/useHiddenPeople'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomList from '@jalwa/hooks/useRoomList'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import useSearchResults from '@jalwa/hooks/useSearchResults'
import useTasks from '@jalwa/hooks/useTasks'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { AtSign, BarChart3, FileText, ImageIcon, LinkIcon, Mic, Search, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import MenuButton from '../shell/MenuButton.tsx'
import useClock from '../components/useClock.ts'
import { Button } from '../components/ui/button.tsx'
import { Input } from '../components/ui/input.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import SearchFilterBar from './SearchFilterBar.tsx'
import { filtersOf, paramsOf, type SearchParams } from './searchParams.ts'
import SearchResultList, { type Place } from './SearchResultList.tsx'

// Messages and files wait for a pause in typing

// No times of its own to move the clock on for, only midnight
const NO_TIMES: string[] = []
const TYPING_PAUSE_MS = 200
// More come at the press of Show more
const PAGE_SIZE = 50

const SHORTCUTS: { filter: SearchFilter; label: string; icon: LucideIcon }[] = [
  { filter: { key: 'has', value: 'photos' }, label: HAS_LABELS.photos, icon: ImageIcon },
  { filter: { key: 'has', value: 'files' }, label: HAS_LABELS.files, icon: FileText },
  { filter: { key: 'has', value: 'voice' }, label: HAS_LABELS.voice, icon: Mic },
  { filter: { key: 'has', value: 'links' }, label: HAS_LABELS.links, icon: LinkIcon },
  { filter: { key: 'has', value: 'polls' }, label: HAS_LABELS.polls, icon: BarChart3 },
  { filter: { key: 'only', value: 'mentions' }, label: ONLY_LABELS.mentions, icon: AtSign },
]

/**
 * The search of everything in the open workspace, as on the phone: rooms, people, tasks, messages and files, with a
 * tab for each kind, filters, and names and dates typed offered as filters. It looks through what this browser has
 * synced, so it works offline. The words and filters live in the address.
 */
const SearchPage = () => {
  const navigate = useNavigate()
  const params: SearchParams = useSearch({ from: '/_app/w/$workspaceId/search' })
  const { me, workspace } = useWorkspace()
  const userId = me.user.id
  const { data: rooms } = useRoomList({ userId, workspaceId: workspace.id })
  const { namesById, nameOf } = usePeopleNames(workspace.id)
  const { hiddenUserIds } = useHiddenPeople()
  const { roomLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { savedByMessage } = useSavedMessages()
  const { asked: tasksAsked, sent: tasksSent } = useTasks({ userId, workspaceId: workspace.id })
  const pausedWords = params.q ?? ''
  const [words, setWords] = useState(pausedWords)
  const [limit, setLimit] = useState(PAGE_SIZE)
  // When the search opened, so times and dates don't shift under it
  // "Today" and the date filters move on at midnight in a tab left open
  const now = useClock(NO_TIMES)
  // The words last put in the address, to tell this page's own change from Back or a hashtag clicked elsewhere
  const sentWords = useRef(pausedWords)
  const input = useRef<HTMLInputElement>(null)
  // The address's search keeps its object while it is unchanged, so this does too
  const filters = useMemo(() => filtersOf(params), [params])
  const kind = params.kind ?? 'all'

  // Replaces the address's search, as each pause in typing would fill the history otherwise
  const onChange = useCallback(
    (next: SearchParams) => {
      void navigate({
        to: '/w/$workspaceId/search',
        params: { workspaceId: workspace.id },
        search: next,
        replace: true,
      })
    },
    [navigate, workspace.id],
  )

  // Words from elsewhere, such as Back, replace what is typed
  useEffect(() => {
    if (pausedWords === sentWords.current) return
    sentWords.current = pausedWords
    setWords(pausedWords)
  }, [pausedWords])

  useEffect(() => {
    if (words === sentWords.current) return
    const timer = setTimeout(() => {
      sentWords.current = words
      setLimit(PAGE_SIZE)
      onChange(paramsOf(words, filters, kind))
    }, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [words, filters, kind, onChange])

  // Someone the person hid stays hidden here too
  const people = useMemo(
    () =>
      [...namesById]
        .filter(([personId]) => !hiddenUserIds.has(personId))
        .map(([personId, name]) => ({ userId: personId, name }))
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    [namesById, hiddenUserIds],
  )
  const names = useMemo((): SearchNames => {
    const roomNames = new Map(rooms.map((room) => [room.room_id, room.name]))
    const labelNames = new Map(roomLabels.map((label) => [label.id, label.name]))
    return {
      personName: (personId) => (hiddenUserIds.has(personId) ? undefined : namesById.get(personId)),
      roomName: (roomId) => roomNames.get(roomId),
      labelName: (labelId) => labelNames.get(labelId),
      now,
    }
  }, [rooms, roomLabels, namesById, hiddenUserIds, now])
  const taskSummaries = useMemo(() => {
    // The last for a message counts: the person's own, then one of someone they look after, then one they sent
    const tasks = [
      ...tasksSent,
      ...tasksAsked.filter((task) => task.for_user_id !== userId),
      ...tasksAsked.filter((task) => task.for_user_id === userId),
    ]
    return new Map(tasks.map((task) => [task.message_id, taskSummaryOf(task, now)]))
  }, [tasksAsked, tasksSent, userId, now])
  const colorOfRoom = useMemo(() => {
    const colorsById = new Map(roomLabels.map((label) => [label.id, label.color]))
    const colorsByRoom = new Map(
      rooms.map((room) => [room.room_id, colorsById.get(parseJsonColumn<string[]>(room.label_ids, [])[0] ?? '')]),
    )
    return (roomId: string) => colorsByRoom.get(roomId) ?? null
  }, [rooms, roomLabels])

  const context = { userId, workspaceId: workspace.id, rooms, people, now }
  const suggestions = suggestionsOf(words, { filters, people, rooms, now })
  const kinds = kindsFrom(undefined)
  const found = useSearchResults({ words, pausedWords, filters, kind, limit }, context)
  const rowsOf = (results: typeof found, hasWords: boolean) => {
    const isOpen = (messageId: string) => taskSummaries.get(messageId)?.isOpen ?? false
    const tasks = results.tasks.toSorted((a, b) => Number(isOpen(b.id)) - Number(isOpen(a.id)))
    return searchItemsOf({ ...results, tasks }, { kind, kinds, filters, hasWords, limit })
  }
  const foundRows = rowsOf(found, Boolean(words.trim()))
  // While "trip pri" is offered as From Priya Patel, the results stay on "trip" rather than say there is nothing
  const isOffering = foundRows.items.length === 0 && suggestions.length > 0
  const rest = isOffering ? (suggestions[0]?.rest ?? '') : ''
  const foundByRest = useSearchResults(rest ? { words: rest, pausedWords: rest, filters, kind, limit } : null, context)
  const shown = rest ? foundByRest : found
  const { items, fullKind } = rest ? rowsOf(foundByRest, true) : foundRows
  const isStart = kind === 'all' && !words.trim() && filtersOn(filters).length === 0
  const tags = useWorkspaceTags(workspace.id, { isShown: isStart })
  const isCounted = Boolean(words.trim()) || filtersOn(filters).length > 0
  const canShowMore =
    fullKind !== null && fullKind !== 'rooms' && fullKind !== 'people' && shown[fullKind].length >= limit

  // Any change starts again from the first page
  const change = (next: { words?: string; filters?: SearchFilters; kind?: SearchKind | 'all' }) => {
    const nextWords = next.words ?? words
    sentWords.current = nextWords
    setWords(nextWords)
    setLimit(PAGE_SIZE)
    onChange(paramsOf(nextWords, next.filters ?? filters, next.kind ?? kind))
  }
  const handleFilter = ({ key, value }: SearchFilter, wordsLeft = words) => {
    change({ words: wordsLeft, filters: { ...filters, [key]: value } })
    input.current?.focus()
  }
  const handleOpenRoom = (roomId: string) => {
    void navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId: workspace.id, roomId } })
  }
  // Their name was how to find them, not a word in their messages
  const handleOpenPerson = (personId: string) => {
    change({ words: '', filters: { ...NO_FILTERS, authorUserId: personId }, kind: 'all' })
  }
  const handleOpenMessage = ({ roomId, messageId }: Place) => {
    void navigate({
      to: '/w/$workspaceId/rooms/$roomId',
      params: { workspaceId: workspace.id, roomId },
      search: { message: messageId },
    })
  }

  const renderBody = () => {
    if (isStart) {
      return (
        <div className='flex flex-col gap-3 px-3'>
          <h2 className='text-sm font-semibold'>Look through</h2>
          <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
            {SHORTCUTS.map(({ filter, label, icon: Icon }) => (
              <Button
                key={label}
                variant='outline'
                className='h-11 justify-start'
                onClick={() => {
                  handleFilter(filter)
                }}
              >
                <Icon className='text-primary' />
                {label}
              </Button>
            ))}
          </div>
          {tags.length > 0 && (
            <>
              <h2 className='mt-3 text-sm font-semibold'>Tags</h2>
              <ul className='flex flex-wrap gap-2' aria-label='Tags'>
                {tags.map((tag) => (
                  <li key={tag}>
                    <Button
                      variant='outline'
                      size='sm'
                      className='text-primary'
                      onClick={() => {
                        change({ words: `#${tag}`, filters: NO_FILTERS, kind: 'all' })
                      }}
                    >
                      #{tag}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className='text-sm text-muted-foreground'>Search looks through what this browser has synced.</p>
        </div>
      )
    }
    if (shown.error && items.length === 0) {
      return (
        <p className='px-3 text-sm text-muted-foreground'>
          Searching messages isn’t working in this browser. Rooms and people still show.
        </p>
      )
    }
    if (items.length === 0) {
      // Said only once the search has finished, so it never flashes up between letters
      if (!shown.isSettled) return null
      if (isOffering && !rest) {
        return <p className='px-3 text-sm text-muted-foreground'>Pick a suggestion to use it as a filter.</p>
      }
      return (
        <div className='flex flex-col items-center gap-1 py-12 text-center'>
          <p className='font-medium'>
            {words.trim() ? `Nothing for “${words.trim()}”` : 'Nothing here'}
            {kind === 'all' ? '' : ` in ${KIND_LABELS[kind]}`}
          </p>
          <p className='text-sm text-muted-foreground'>Search looks through what this browser has synced.</p>
          {kind !== 'all' && (
            <Button
              variant='link'
              onClick={() => {
                change({ kind: 'all' })
              }}
            >
              Search everything
            </Button>
          )}
        </div>
      )
    }
    return (
      <>
        <SearchResultList
          items={items}
          words={rest || words}
          userId={userId}
          colorOfRoom={colorOfRoom}
          savedByMessage={savedByMessage}
          taskSummaries={taskSummaries}
          now={now}
          nameOf={nameOf}
          onOpenRoom={handleOpenRoom}
          onOpenPerson={handleOpenPerson}
          onOpenMessage={handleOpenMessage}
          onSeeAll={($kind) => {
            change({ kind: $kind })
          }}
        />
        {canShowMore && (
          <Button
            variant='outline'
            className='mx-3 mt-3'
            onClick={() => {
              setLimit(limit + PAGE_SIZE)
            }}
          >
            Show more
          </Button>
        )}
        {shown.error && (
          <p className='px-3 pt-3 text-sm text-muted-foreground'>
            Searching messages isn’t working in this browser. Rooms and people still show.
          </p>
        )}
      </>
    )
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='border-b px-3 pt-3 pb-3 md:px-6 md:pt-5'>
        <div className='mx-auto flex max-w-3xl flex-col gap-3 md:px-3'>
          <div className='flex items-center gap-1'>
            <MenuButton />
            <div className='relative flex-1'>
              <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                ref={input}
                type='search'
                aria-label='Search'
                placeholder='Search rooms, people and messages'
                className='h-10 pl-9 text-base'
                autoFocus
                value={words}
                onChange={(event) => {
                  setWords(event.target.value)
                }}
              />
            </div>
          </div>
          <SearchFilterBar
            filters={filters}
            names={names}
            people={people}
            rooms={rooms}
            roomLabels={roomLabels}
            onChange={(next) => {
              change({ filters: next })
            }}
          />
          {suggestions.length > 0 && (
            <div className='flex flex-wrap items-center gap-1.5' aria-label='Suggested filters' role='group'>
              <span className='text-xs text-muted-foreground'>Use as a filter:</span>
              {suggestions.map((suggestion) => (
                <Button
                  key={`${suggestion.filter.key}:${suggestion.filter.value}`}
                  variant='secondary'
                  size='sm'
                  className='h-7 rounded-full'
                  onClick={() => {
                    handleFilter(suggestion.filter, suggestion.rest)
                  }}
                >
                  {filterLabelOf(suggestion.filter, names)}
                </Button>
              ))}
            </div>
          )}
          {!isStart && (
            <div role='tablist' aria-label='Kinds' className='-mb-3 flex gap-1 overflow-x-auto'>
              {(['all', ...kinds] as const).map(($kind) => {
                const isChosen = kind === $kind
                const count = $kind !== 'all' && isCounted ? ` ${countTextOf($kind, shown, limit)}` : ''
                return (
                  <button
                    key={$kind}
                    type='button'
                    role='tab'
                    aria-selected={isChosen}
                    className={`border-b-2 px-3 pb-2 text-sm whitespace-nowrap ${isChosen ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                    onClick={() => {
                      change({ kind: $kind })
                    }}
                  >
                    {$kind === 'all' ? 'All' : KIND_LABELS[$kind]}
                    {count}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <div className='flex-1 overflow-y-auto px-6 py-4'>
        <div className='mx-auto max-w-3xl'>{renderBody()}</div>
      </div>
    </div>
  )
}

export default SearchPage
