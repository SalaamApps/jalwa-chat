import nextPlaybackRateOf, { type PlaybackRate } from '@jalwa/client/nextPlaybackRateOf'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import markVoiceNoteHeard from '@jalwa/client/writes/markVoiceNoteHeard'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { File } from 'expo-file-system'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alert } from 'react-native'
import { Audio, AudioContext, type AudioTagHandle } from 'react-native-audio-api'
import { type SharedValue, useSharedValue } from 'react-native-reanimated'

import { downloadFile, pendingDirectoryOf } from '../attachments/files.ts'
import { fileUrlOf } from '../attachments/useFileSource.ts'
import { useSession } from '../auth/SessionContext.tsx'

// A sent note, or with `uri` a note on this phone not sent yet, such as one waiting in a draft
export type VoiceNote = Pick<AttachmentRow, 'id' | 'stored_file_id' | 'name' | 'duration_ms'> & {
  authorName: string
  // Its message, once sent, so playing it stops it waiting for the person it replied to
  message_id?: string
  uri?: string
}

// What starts, stops and steers a note: the same functions for as long as the app runs, so the room never redraws for
// a note playing
type VoicePlayerActions = {
  // Plays a note, then each of `next` in turn, as WhatsApp does with a row of voice notes
  play: (note: VoiceNote, next?: VoiceNote[]) => void
  toggle: () => void
  seek: (fraction: number) => void
  nextRate: () => void
  close: () => void
}

// Where the note playing is, for its own message and the mini player
type VoicePlayerState = {
  current: VoiceNote | null
  isPlaying: boolean
  isLoading: boolean
  rate: PlaybackRate
  // Whole seconds played, for the time shown; progress moves smoothly on the UI thread
  positionSeconds: number
  progress: SharedValue<number>
}

const ActionsContext = createContext<VoicePlayerActions | null>(null)
const StateContext = createContext<VoicePlayerState | null>(null)

/**
 * Plays voice notes, one at a time, for the whole app, so a note keeps playing while the person scrolls or leaves
 * the room, shown in the mini player. A note downloads once into the file cache, so it plays again offline; the
 * person's own note still waiting to upload plays from where it waits.
 */
export const VoicePlayerProvider = ({ children }: { children: ReactNode }) => {
  const { session, request } = useSession()
  const userId = session?.userId ?? ''
  const db = useClientDatabase()
  const audio = useRef<AudioTagHandle>(null)
  const [context] = useState(() => new AudioContext())
  const [current, setCurrent] = useState<VoiceNote | null>(null)
  const [uri, setUri] = useState<string | null>(null)
  // The same object while the note is the same, as a new one makes the element load the file again
  const source = useMemo(() => (uri ? { uri } : null), [uri])
  const [isPlaying, setPlaying] = useState(false)
  const [rate, setRate] = useState<PlaybackRate>(1)
  const [positionSeconds, setPositionSeconds] = useState(0)
  const progress = useSharedValue(0)
  const queue = useRef<VoiceNote[]>([])
  // Each play's number, so a slow download for an earlier tap never plays over the note tapped since
  const playing = useRef(0)
  const isPlayingRef = useRef(false)
  isPlayingRef.current = isPlaying
  const duration = useRef(0)
  duration.current = (current?.duration_ms ?? 0) / 1000

  // Done with sound, so the system can stop the output and let music the note interrupted carry on
  const close = useCallback(() => {
    playing.current += 1
    audio.current?.pause()
    queue.current = []
    setCurrent(null)
    setUri(null)
    setPlaying(false)
    void context.suspend()
  }, [context])

  const play = useCallback(
    (note: VoiceNote, next: VoiceNote[] = []) => {
      playing.current += 1
      const thisPlay = playing.current
      queue.current = next
      setCurrent(note)
      setUri(null)
      setPositionSeconds(0)
      progress.value = 0
      // A context starts suspended, as on the web, until it's asked to run
      void context.resume()
      if (note.message_id) {
        markVoiceNoteHeard(db, { messageId: note.message_id, userId }).catch((error: unknown) => {
          console.warn('[VOICE] Could not mark the voice note heard', error)
        })
      }
      const pending = note.uri ? new File(note.uri) : new File(pendingDirectoryOf(userId), note.stored_file_id)
      const found = pending.exists
        ? Promise.resolve(pending)
        : fileUrlOf(request, note.stored_file_id).then((url) => downloadFile(note.stored_file_id, note.name, url))
      found
        .then((file) => {
          if (playing.current === thisPlay) setUri(file.uri)
        })
        .catch((error: unknown) => {
          if (playing.current !== thisPlay) return
          console.warn('[VOICE] Could not get the voice note', error)
          close()
          Alert.alert('Can’t play the voice note', 'Check your connection and try again.')
        })
    },
    [request, progress, context, userId, close, db],
  )

  useEffect(
    () => () => {
      void context.close()
    },
    [context],
  )

  const actions = useMemo<VoicePlayerActions>(
    () => ({
      play,
      close,
      toggle: () => {
        if (isPlayingRef.current) {
          audio.current?.pause()
          return
        }
        void context.resume()
        audio.current?.play()
      },
      seek: (fraction) => {
        const clamped = Math.min(Math.max(fraction, 0), 1)
        progress.value = clamped
        audio.current?.seekToTime(duration.current * clamped)
      },
      nextRate: () => {
        setRate(nextPlaybackRateOf)
      },
    }),
    [play, close, context, progress],
  )

  const state = useMemo<VoicePlayerState>(
    () => ({ current, isPlaying, isLoading: current !== null && uri === null, rate, positionSeconds, progress }),
    [current, isPlaying, uri, rate, positionSeconds, progress],
  )

  // Kept steady, as the element restarts its position tracking whenever its callback changes
  const handlePosition = useCallback(
    (seconds: number) => {
      progress.value = duration.current > 0 ? Math.min(seconds / duration.current, 1) : 0
      setPositionSeconds((before) => (Math.floor(seconds) === before ? before : Math.floor(seconds)))
    },
    [progress],
  )
  const handlePlay = useCallback(() => {
    setPlaying(true)
  }, [])
  const handlePause = useCallback(() => {
    setPlaying(false)
  }, [])
  const handleEnded = useCallback(() => {
    setPlaying(false)
    progress.value = 0
    const [next, ...rest] = queue.current
    if (next) play(next, rest)
    else close()
  }, [progress, play, close])
  const handleError = useCallback(
    (error: Error) => {
      console.warn('[VOICE] Could not play the voice note', error)
      close()
    },
    [close],
  )

  return (
    <ActionsContext value={actions}>
      <StateContext value={state}>
        {children}
        {source && current && (
          <Audio
            key={current.id}
            ref={audio}
            context={context}
            source={source}
            autoPlay
            playbackRate={rate}
            preservesPitch
            onPlay={handlePlay}
            onPause={handlePause}
            onPositionChange={handlePosition}
            onEnded={handleEnded}
            onError={handleError}
          />
        )}
      </StateContext>
    </ActionsContext>
  )
}

export const useVoicePlayerActions = () => {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('useVoicePlayerActions needs a VoicePlayerProvider')
  return actions
}

/** The note playing and the actions, for what draws it: its message and the mini player. */
export const useVoicePlayer = () => {
  const state = useContext(StateContext)
  if (!state) throw new Error('useVoicePlayer needs a VoicePlayerProvider')
  return { ...state, ...useVoicePlayerActions() }
}
