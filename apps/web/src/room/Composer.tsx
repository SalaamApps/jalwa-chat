import continueListOf from '@jalwa/client/continueListOf'
import { formatDuration } from '@jalwa/client/fileSizes'
import { hashtagQueryOf, insertHashtag } from '@jalwa/client/hashtagQuery'
import { isEditable } from '@jalwa/client/messageActionsOf'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import { insertMention, mentionablePeopleOf, mentionQueryOf, pickedMentionsOf } from '@jalwa/client/mentionQuery'
import { toEditableText, toMessageContent } from '@jalwa/client/mentionText'
import pickedProblemOf from '@jalwa/client/pickedProblemOf'
import editMessage from '@jalwa/client/writes/editMessage'
import postMessage from '@jalwa/client/writes/postMessage'
import saveDraft from '@jalwa/client/writes/saveDraft'
import scheduleMessage from '@jalwa/client/writes/scheduleMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useDraft from '@jalwa/hooks/useDraft'
import useMentionablePeople from '@jalwa/hooks/useMentionablePeople'
import useTagSuggestions from '@jalwa/hooks/useTagSuggestions'
import { RoomKind } from '@jalwa/shared/rooms'
import { cn } from 'cn'
import {
  BarChart3,
  CalendarPlus,
  Clock,
  FileText,
  Headset,
  Megaphone,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  SendHorizontal,
  Smile,
  SquareCheck,
  Trash2,
  X,
} from 'lucide-react'
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import messageOf from '../components/messageOf.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import EmojiPicker from '../components/EmojiPicker.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover.tsx'
import { useTyping } from '../data/TypingContext.tsx'
import lineOf from './lineOf.ts'
import EventDialog from './EventDialog.tsx'
import ImageEditorDialog from './ImageEditorDialog.tsx'
import PollDialog from './PollDialog.tsx'
import { useRoom } from './RoomContext.tsx'
import ScheduleDialog from './ScheduleDialog.tsx'
import sendFiles from './sendFiles.ts'
import TaskDialog from './TaskDialog.tsx'
import useVoiceRecorder from './useVoiceRecorder.ts'

export type ComposerHandle = { addFiles: (files: File[]) => void; focus: () => void }

type Props = {
  // In a thread, its first message, and in a task's private thread, whose it is
  threadId?: string | null
  threadUserId?: string | null
  // What shows above it, oldest first, for ↑ to edit the person's newest
  messages: MessageRow[]
  placeholder: string
  ref?: Ref<ComposerHandle>
}

type Staged = { id: string; file: File; previewUrl: string | null }

// A GIF would stop moving, so only still photos can be edited
const isEditableImage = (type: string) => ['image/jpeg', 'image/png', 'image/webp'].includes(type)

// Saving the draft waits for a pause in typing
const DRAFT_SAVE_MS = 400
const SUGGESTIONS_MAX = 6
// Past this, a recording has enough in it to ask before another microphone starts it again
const MICROPHONE_CONFIRM_MS = 3000
// How tall the field grows before it scrolls
const FIELD_MAX_PX = 200

type Suggestion = { key: string; label: string; detail: string | null; pick: () => void }

/**
 * The bar at the foot of a room or thread, in a rounded pill as on the phone. Enter sends and Shift+Enter starts a new
 * line. Typing @ offers the room's people and # the tags used in the workspace. Files come from the + menu, a paste or
 * a drop, and the microphone records a voice note while the field is empty. What is written is kept as a draft on
 * this device until sent.
 */
const Composer = ({ threadId = null, threadUserId = null, messages, placeholder, ref }: Props) => {
  const db = useClientDatabase()
  const {
    room,
    members: roomMembers,
    userId,
    extras,
    canInRoom,
    canPost,
    canSendFiles,
    quote,
    setQuote,
    editing,
    setEditing,
    nameOf,
    onAction,
  } = useRoom()
  const { sendTyping } = useTyping()
  // Whom it can mention, the workspace's admins too in a support conversation
  const members = useMentionablePeople({
    workspaceId: room.workspace_id,
    members: roomMembers,
    isSupport: room.kind === RoomKind.support,
  })
  // A thread's draft is its own, kept apart from the room's, so the room list never shows it
  const draftKey = threadId ? `${room.room_id}/${threadId}${threadUserId ? `/${threadUserId}` : ''}` : room.room_id
  const draft = useDraft(draftKey)
  const field = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [cursor, setCursor] = useState(0)
  const [hasLoadedDraft, setLoadedDraft] = useState(false)
  const [files, setFiles] = useState<Staged[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const editingPhoto = files.find((staged) => staged.id === editingId)
  const handleCloseEditor = useCallback(() => {
    setEditingId(null)
  }, [])
  const [problem, setProblem] = useState<string | null>(null)
  const [isSending, setSending] = useState(false)
  const [dialog, setDialog] = useState<'poll' | 'task' | 'event' | 'schedule' | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const voice = useVoiceRecorder()
  // Who each name picked from the suggestions means, for names two people share
  const picked = useRef(new Map<string, string>())
  // The text last saved as the draft, and the latest text, so leaving the room saves what is left
  const savedText = useRef<string | null>(null)
  const latestText = useRef(text)
  latestText.current = text
  // Quoting is the room's composer's, never a thread's
  const quoted = threadId ? null : quote
  const myEditing = editing?.threadId === threadId ? editing : null

  // The draft fills the field once, when it is first read, unless something was typed while it was being read
  if (!hasLoadedDraft && draft !== null) {
    setLoadedDraft(true)
    savedText.current = draft.content
    if (!text) {
      setText(draft.content)
      setCursor(draft.content.length)
    }
  }

  const keepDraft = useCallback(
    (content: string) => {
      if (savedText.current === null || content === savedText.current) return
      savedText.current = content
      saveDraft(db, { roomId: draftKey, content }).catch((error: unknown) => {
        console.warn('[COMPOSER] Could not keep the draft', error)
      })
    },
    [db, draftKey],
  )

  // Editing sets aside what was being written, and puts it back after
  const setAside = useRef<string | null>(null)

  useEffect(() => {
    if (myEditing) return
    const timer = setTimeout(() => {
      keepDraft(text)
    }, DRAFT_SAVE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text, keepDraft, myEditing])

  // Leaving the room, or another room opening in its place, keeps what was typed since the last save
  useEffect(
    () => () => {
      keepDraft(setAside.current ?? latestText.current)
    },
    [keepDraft],
  )

  // Where a continued list puts the cursor, set as soon as the field has the new text, before the next key lands
  const listCursor = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (listCursor.current === null) return
    field.current?.setSelectionRange(listCursor.current, listCursor.current)
    listCursor.current = null
  })

  const [isPickingEmoji, setPickingEmoji] = useState(false)
  const confirm = useConfirm()

  // Another microphone starts the note again, so one with sound in it is thrown away only when asked
  const handleChooseMicrophone = async (deviceId: string) => {
    if (!voice.isSilent && voice.elapsedMs > MICROPHONE_CONFIRM_MS) {
      const isConfirmed = await confirm({
        title: 'Start again with this microphone?',
        description: 'What’s recorded so far is thrown away.',
        confirmLabel: 'Start again',
        isDestructive: true,
      })
      if (!isConfirmed) return
    }
    await voice.chooseMicrophone(deviceId)
  }

  // An emoji goes in where the cursor is, and writing carries on after it
  const handlePickEmoji = (emoji: string) => {
    setPickingEmoji(false)
    setText(text.slice(0, cursor) + emoji + text.slice(cursor))
    moveCursor(cursor + emoji.length)
  }

  const moveCursor = (position: number) => {
    setCursor(position)
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(position, position)
    })
  }

  useEffect(() => {
    if (!myEditing) {
      // Editing ended from outside, such as by choosing Reply: what was being written comes back
      if (setAside.current !== null) {
        setText(setAside.current)
        setAside.current = null
        picked.current.clear()
      }
      return
    }
    const nameById = new Map(members.map((member) => [member.user_id, member.name ?? '']))
    // The people the message mentions keep being the ones meant, even where two share a name
    for (const [name, personId] of pickedMentionsOf(myEditing.content, members)) picked.current.set(name, personId)
    const editable = toEditableText(myEditing.content, (personId) => nameById.get(personId) ?? 'Someone')
    // Editing another message while editing keeps what was set aside the first time
    setAside.current ??= latestText.current
    setText(editable)
    moveCursor(editable.length)
  }, [myEditing?.messageId])

  useEffect(() => {
    if (quoted) field.current?.focus()
  }, [quoted])

  // The field grows with its text, up to a point
  useLayoutEffect(() => {
    const element = field.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, FIELD_MAX_PX)}px`
  }, [text])

  // Photo previews are let go when they leave the tray
  const stagedRef = useRef(files)
  stagedRef.current = files
  useEffect(
    () => () => {
      for (const staged of stagedRef.current) if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
    },
    [],
  )

  const addFiles = (added: File[]) => {
    if (added.length === 0) return
    if (!canSendFiles) {
      setProblem('You can’t send files here.')
      return
    }
    setProblem(null)
    setFiles((current) => [
      ...current,
      ...added.map((file) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      })),
    ])
    field.current?.focus()
  }

  const replaceFile = (id: string, edited: File) => {
    setFiles((current) =>
      current.map((staged) => {
        if (staged.id !== id) return staged
        if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
        return { id, file: edited, previewUrl: URL.createObjectURL(edited) }
      }),
    )
  }

  const removeFile = (id: string) => {
    setFiles((current) => {
      const gone = current.find((staged) => staged.id === id)
      if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl)
      return current.filter((staged) => staged.id !== id)
    })
  }

  useImperativeHandle(ref, () => ({
    addFiles,
    focus: () => {
      field.current?.focus()
    },
  }))

  const stopEditing = () => {
    setText(setAside.current ?? '')
    setAside.current = null
    picked.current.clear()
    setEditing(null)
  }

  const clearSent = () => {
    setText('')
    setCursor(0)
    picked.current.clear()
    if (quoted) setQuote(null)
  }

  const ids = { roomId: room.room_id, workspaceId: room.workspace_id, userId }
  const contentOf = () => toMessageContent(text.trim(), mentionablePeopleOf(members, picked.current))

  const handleSend = async () => {
    if (isSending || voice.isRecording) return
    const content = contentOf()

    if (myEditing) {
      if (!content) return
      // The version it changes goes with it, so an edit made elsewhere since is refused rather than lost
      editMessage(db, { messageId: myEditing.messageId, content, editBaseAt: myEditing.editBaseAt }).catch(
        (error: unknown) => {
          console.error('[COMPOSER] Could not edit the message', error)
        },
      )
      picked.current.clear()
      stopEditing()
      return
    }

    if (files.length > 0) {
      const found = pickedProblemOf(files.map(({ file }) => ({ name: file.name, sizeBytes: file.size })))
      if (found) {
        setProblem(found)
        return
      }
      setSending(true)
      setProblem(null)
      // The text goes with the files at once, so what is typed during a long upload is the next message's
      const sentText = text
      const sentQuote = quoted
      clearSent()
      try {
        await sendFiles(db, {
          ...ids,
          organisationId: room.organisation_id,
          content,
          replyToMessageId: sentQuote?.id ?? null,
          threadId,
          threadUserId,
          files: files.map(({ file }) => ({ file })),
        })
        for (const staged of files) if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
        setFiles([])
        keepDraft(latestText.current)
      } catch (error) {
        setProblem(messageOf(error))
        // The files stay staged to try again, with their text unless something new was typed since
        if (!latestText.current) {
          setText(sentText)
          if (sentQuote) setQuote(sentQuote)
        }
      } finally {
        setSending(false)
      }
      return
    }

    if (!content) return
    const sentText = text
    const sentQuote = quoted
    clearSent()
    postMessage(db, { ...ids, content, replyToMessageId: sentQuote?.id ?? null, threadId, threadUserId })
      .then(() => {
        keepDraft('')
      })
      .catch((error: unknown) => {
        // A failed write on the device puts the text back, unless something new was typed since
        console.error('[COMPOSER] Could not write the message', error)
        if (latestText.current) return
        setText(sentText)
        if (sentQuote) setQuote(sentQuote)
      })
  }

  const handleSchedule = (sendAt: Date) => {
    const content = contentOf()
    setDialog(null)
    if (!content) return
    const sentText = text
    const sentQuote = quoted
    clearSent()
    // The server posts it when it is due; until then it waits on the device and under Scheduled
    scheduleMessage(db, {
      ...ids,
      content,
      replyToMessageId: sentQuote?.id ?? null,
      threadId,
      sendAt: sendAt.toISOString(),
    })
      .then(() => {
        keepDraft('')
      })
      .catch((error: unknown) => {
        console.error('[COMPOSER] Could not schedule the message', error)
        if (latestText.current) return
        setText(sentText)
        if (sentQuote) setQuote(sentQuote)
      })
  }

  const handleVoiceSend = async () => {
    const recording = await voice.stop()
    if (!recording) return
    setSending(true)
    setProblem(null)
    // Recorded while quoting a message, it answers it, so it waits for that message's author until they play it
    const sentQuote = quoted
    try {
      await sendFiles(db, {
        ...ids,
        organisationId: room.organisation_id,
        content: '',
        replyToMessageId: sentQuote?.id ?? null,
        threadId,
        threadUserId,
        files: [recording],
      })
      if (sentQuote) setQuote(null)
    } catch (error) {
      setProblem(messageOf(error))
    } finally {
      setSending(false)
    }
  }

  // What is being typed after an @ or a #, and what it could be
  const mentionStart = mentionQueryOf(text, cursor)
  const tagStart = hashtagQueryOf(text, cursor)
  const tags = useTagSuggestions(room.workspace_id, tagStart).slice(0, SUGGESTIONS_MAX)
  const canMentionAll = canInRoom('message.mention_all')
  const people = [
    ...(canMentionAll
      ? [
          { key: 'all', name: 'all', label: '@all', detail: 'Everyone in the room' },
          { key: 'important', name: 'important', label: '@important', detail: 'Everyone, with reminders' },
        ]
      : []),
    ...members
      .filter((member) => member.user_id !== userId && member.name)
      .map((member) => ({
        key: member.user_id,
        name: member.name ?? '',
        label: member.name ?? '',
        detail: member.title,
      })),
  ]
  const suggestions: Suggestion[] =
    mentionStart === null
      ? tags.map((tag) => ({
          key: `#${tag}`,
          label: `#${tag}`,
          detail: null,
          pick: () => {
            const inserted = insertHashtag(text, cursor, tag)
            setText(inserted.text)
            moveCursor(inserted.cursor)
          },
        }))
      : people
          .filter((person) =>
            person.name
              .toLowerCase()
              .split(/\s+/)
              .some((word) => word.startsWith(mentionStart.toLowerCase())),
          )
          .slice(0, SUGGESTIONS_MAX)
          .map((person) => ({
            key: person.key,
            label: person.label,
            detail: person.detail,
            pick: () => {
              picked.current.set(person.name, person.key)
              const inserted = insertMention(text, cursor, person.name)
              setText(inserted.text)
              moveCursor(inserted.cursor)
            },
          }))
  const active = Math.min(activeIndex, Math.max(0, suggestions.length - 1))

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return
    if (suggestions.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((active + step + suggestions.length) % suggestions.length)
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault()
        suggestions[active]?.pick()
        setActiveIndex(0)
        return
      }
    }
    // ↑ in an empty field edits the person's newest message here, as in Slack; Alt+↑ is the room above's
    const hasModifier = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    if (event.key === 'ArrowUp' && !hasModifier && !text && files.length === 0 && !myEditing && !quoted) {
      // Never an older one: after a photo or a poll, ↑ reaching back days to change a message would surprise
      const newest = messages.findLast((message) => message.author_user_id === userId && !message.deleted_at)
      const canEdit =
        newest &&
        isEditable({
          isMine: true,
          hasText: newest.content !== '',
          isPollTaskOrEvent:
            extras.pollsByMessage.has(newest.id) ||
            extras.tasksByMessage.has(newest.id) ||
            extras.eventsByMessage.has(newest.id),
          isForward: extras.forwardsByMessage.has(newest.id),
          canPost,
        })
      if (!canEdit) return
      event.preventDefault()
      onAction('edit', newest)
      return
    }
    if (event.key === 'Escape' && (myEditing ?? quoted)) {
      // Taken here, so the panel beside the room stays open
      event.preventDefault()
      if (myEditing) stopEditing()
      else setQuote(null)
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void handleSend()
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...event.clipboardData.files]
    if (pasted.length === 0) return
    event.preventDefault()
    addFiles(pasted)
  }

  if (!canPost) {
    return (
      <div className='flex items-center justify-center gap-2 px-4 py-4 text-muted-foreground'>
        <Megaphone className='size-4' />
        Only admins can post here.
      </div>
    )
  }

  const hasText = Boolean(text.trim())
  // A task's private thread has no scheduled messages, and scheduled ones carry no files
  const canSchedule = !myEditing && hasText && files.length === 0 && !threadUserId
  const canRecord = canSendFiles && !hasText && files.length === 0 && !myEditing

  return (
    <div className='relative px-4 pt-1 pb-4'>
      {suggestions.length > 0 && (
        <ul
          role='listbox'
          aria-label={mentionStart === null ? 'Tags' : 'People'}
          className='absolute inset-x-4 bottom-full mb-1 flex flex-col overflow-hidden rounded-xl border bg-popover p-1 shadow-lg'
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.key}
              role='option'
              aria-selected={index === active}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5',
                index === active && 'bg-accent',
              )}
              onMouseEnter={() => {
                setActiveIndex(index)
              }}
              onMouseDown={(event) => {
                // Keeps the field focused, where the pick goes
                event.preventDefault()
                suggestion.pick()
                setActiveIndex(0)
              }}
            >
              {mentionStart !== null && <InitialsAvatar name={suggestion.label} className='size-6 text-[10px]' />}
              <span className='font-medium'>{suggestion.label}</span>
              {suggestion.detail && <span className='truncate text-xs text-muted-foreground'>{suggestion.detail}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className='flex flex-col rounded-3xl border bg-card shadow-xs focus-within:border-ring/60'>
        {(quoted ?? myEditing) && (
          <div className='flex items-center gap-2 border-b px-4 py-2 text-xs'>
            {myEditing ? <Pencil className='size-3.5 text-primary' /> : <Reply className='size-3.5 text-primary' />}
            <span className='min-w-0 flex-1 truncate'>
              {myEditing ? (
                <span className='font-semibold text-primary'>Editing your message</span>
              ) : (
                quoted && (
                  <>
                    <span className='font-semibold text-primary'>
                      Replying to {quoted.author_user_id === userId ? 'yourself' : nameOf(quoted.author_user_id)}
                    </span>{' '}
                    <span className='text-muted-foreground'>{lineOf(quoted, nameOf)}</span>
                  </>
                )
              )}
            </span>
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label={myEditing ? 'Stop editing' : 'Stop replying'}
              onClick={() => {
                if (myEditing) stopEditing()
                else setQuote(null)
              }}
            >
              <X />
            </Button>
          </div>
        )}

        {files.length > 0 && (
          <ul aria-label='Files to send' className='flex flex-wrap gap-2 border-b px-3 py-2'>
            {files.map((staged) => (
              <li key={staged.id} className='group/file relative'>
                {staged.previewUrl ? (
                  <img className='size-16 rounded-lg object-cover' src={staged.previewUrl} alt={staged.file.name} />
                ) : (
                  <span className='flex h-16 w-40 items-center gap-2 rounded-lg bg-muted px-2 text-xs'>
                    <FileText className='size-5 shrink-0 text-muted-foreground' />
                    <span className='line-clamp-2 break-all'>{staged.file.name}</span>
                  </span>
                )}
                {staged.previewUrl && isEditableImage(staged.file.type) && (
                  <button
                    type='button'
                    aria-label={`Edit ${staged.file.name}`}
                    className='absolute -bottom-1.5 -left-1.5 flex size-6 items-center justify-center rounded-full bg-foreground text-background'
                    onClick={() => {
                      setEditingId(staged.id)
                    }}
                  >
                    <Pencil className='size-3' />
                  </button>
                )}
                <button
                  type='button'
                  aria-label={`Remove ${staged.file.name}`}
                  className='absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background'
                  onClick={() => {
                    removeFile(staged.id)
                  }}
                >
                  <X className='size-3' />
                </button>
              </li>
            ))}
          </ul>
        )}

        {voice.isRecording ? (
          <div className='flex items-center gap-3 px-3 py-2'>
            <Button
              variant='ghost'
              size='icon'
              className='rounded-full text-destructive'
              aria-label='Throw away the recording'
              onClick={voice.cancel}
            >
              <Trash2 />
            </Button>
            <span className='size-2.5 animate-pulse rounded-full bg-destructive' />
            <span className='tabular-nums'>Recording {formatDuration(voice.elapsedMs)}</span>
            <span role='status' className='flex-1 text-sm text-destructive'>
              {voice.isSilent && 'No sound. Check the microphone'}
            </span>
            {voice.microphones.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant='ghost' size='icon' className='rounded-full' aria-label='Choose the microphone'>
                    <Headset />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  <DropdownMenuLabel>Record from</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={voice.microphoneId ?? ''}
                    onValueChange={(deviceId) => void handleChooseMicrophone(deviceId)}
                  >
                    {voice.microphones.map((microphone, index) => (
                      <DropdownMenuRadioItem key={microphone.deviceId} value={microphone.deviceId}>
                        {microphone.label || `Microphone ${String(index + 1)}`}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {voice.isSilent ? (
              <Button variant='outline' className='rounded-full' onClick={() => void handleVoiceSend()}>
                Send anyway
              </Button>
            ) : (
              <Button
                size='icon'
                className='rounded-full'
                aria-label='Send the voice note'
                onClick={() => void handleVoiceSend()}
              >
                <SendHorizontal />
              </Button>
            )}
          </div>
        ) : (
          <div className='flex items-end gap-1 px-2 py-1.5'>
            {!myEditing && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant='ghost' size='icon' className='rounded-full' aria-label='Add'>
                    <Plus />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side='top' align='start'>
                  {canSendFiles && (
                    <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
                      <Paperclip />
                      Photos or files
                    </DropdownMenuItem>
                  )}
                  {!threadId && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setDialog('poll')
                      }}
                    >
                      <BarChart3 />
                      Poll
                    </DropdownMenuItem>
                  )}
                  {!threadId && canInRoom('todo.create') && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setDialog('task')
                      }}
                    >
                      <SquareCheck />
                      Task
                    </DropdownMenuItem>
                  )}
                  {!threadId && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setDialog('event')
                      }}
                    >
                      <CalendarPlus />
                      Event
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={!canSchedule}
                    onSelect={() => {
                      setDialog('schedule')
                    }}
                  >
                    <Clock />
                    Schedule message
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <textarea
              ref={field}
              rows={1}
              aria-label={placeholder}
              placeholder={placeholder}
              className='max-h-[200px] min-h-9 flex-1 resize-none bg-transparent px-2 py-2 leading-5 outline-none placeholder:text-muted-foreground'
              value={text}
              onChange={(event) => {
                const { value, selectionStart } = event.target
                const continued = continueListOf(text, value, selectionStart - 1)
                setText(continued?.text ?? value)
                listCursor.current = continued?.cursor ?? null
                setCursor(continued?.cursor ?? selectionStart)
                setActiveIndex(0)
                // Nobody sees typing in a task's private thread
                if (event.target.value.trim() && !threadUserId) sendTyping(room.room_id)
              }}
              onSelect={(event) => {
                setCursor(event.currentTarget.selectionStart)
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
            />
            <Popover open={isPickingEmoji} onOpenChange={setPickingEmoji}>
              <PopoverTrigger asChild>
                <Button variant='ghost' size='icon' className='rounded-full text-muted-foreground' aria-label='Emoji'>
                  <Smile />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className='w-auto'
                align='end'
                // The field keeps the focus, to carry on writing after the emoji
                onCloseAutoFocus={(event) => {
                  event.preventDefault()
                }}
              >
                <EmojiPicker onPick={handlePickEmoji} />
              </PopoverContent>
            </Popover>
            {canRecord ? (
              <Button
                variant='ghost'
                size='icon'
                className='rounded-full'
                aria-label='Record a voice note'
                disabled={isSending}
                onClick={() => void voice.start()}
              >
                <Mic />
              </Button>
            ) : (
              <Button
                size='icon'
                className='rounded-full'
                aria-label={myEditing ? 'Save the change' : 'Send'}
                disabled={isSending || (!hasText && files.length === 0)}
                onClick={() => void handleSend()}
              >
                <SendHorizontal />
              </Button>
            )}
          </div>
        )}
      </div>
      {(problem ?? voice.error) && <p className='mt-1.5 px-4 text-xs text-destructive'>{problem ?? voice.error}</p>}
      {isSending && <p className='mt-1.5 px-4 text-xs text-muted-foreground'>Sending…</p>}

      <input
        ref={fileInput}
        className='hidden'
        type='file'
        multiple
        onChange={(event) => {
          addFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      {dialog === 'poll' && (
        <PollDialog
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {dialog === 'task' && (
        <TaskDialog
          quoting={
            quoted && { messageId: quoted.id, name: nameOf(quoted.author_user_id), text: lineOf(quoted, nameOf) }
          }
          onSent={() => {
            setQuote(null)
          }}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {dialog === 'event' && (
        <EventDialog
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {editingPhoto && (
        <ImageEditorDialog
          file={editingPhoto.file}
          onDone={(edited) => {
            replaceFile(editingPhoto.id, edited)
            setEditingId(null)
          }}
          onClose={handleCloseEditor}
        />
      )}
      {dialog === 'schedule' && (
        <ScheduleDialog
          onSchedule={handleSchedule}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
    </div>
  )
}

export default Composer
