import { File } from 'expo-file-system'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { AudioManager, AudioRecorder, FileDirectory, FileFormat, FilePreset } from 'react-native-audio-api'
import { WorkletAudioContext, WorkletNode } from 'react-native-audio-worklets'
import { useSharedValue } from 'react-native-reanimated'

import waveformOf, { SILENT_PEAK } from '@jalwa/client/waveformOf'

import adtsLengthOf from './adtsLengthOf.ts'

// How many of the latest peaks the recording bar draws
export const LIVE_BARS = 32
// The longest a note records for, which also bounds the peaks kept for its waveform
export const MAX_NOTE_MS = 30 * 60 * 1000

// Recorders open in any room, so a restart to update can wait rather than lose a note
let openRecorders = 0
export const isRecordingVoiceNote = () => openRecorders > 0

// isSilent is known only for a note just recorded, not one sent from its draft
export type Recording = { uri: string; durationMs: number; waveform: number[]; isSilent?: boolean }

const KEEP_AWAKE_TAG = 'voice-note'

type Session = { recorder: AudioRecorder; context: WorkletAudioContext }

// Where a recording is written, under the app's documents, which the system never clears; named before it starts, so
// a draft can point at it while it records
export type RecordingOutput = { subDirectory: string; fileName: string }

export const fileUriOf = (path: string) => (path.startsWith('file://') ? path : `file://${path}`)

/** Deletes a recorded file once it's sent or thrown away, so a private note never stays behind on the phone. */
export const deleteRecording = (uri: string) => {
  try {
    const file = new File(uri)
    if (file.exists) file.delete()
  } catch (error) {
    console.warn('[VOICE] Could not delete the recording', error)
  }
}

/** A recording's length from its file, as the recorder gives none for raw AAC on iPhone. */
export const recordedLengthOf = async (uri: string) => adtsLengthOf(await new File(uri).bytes())

/**
 * Records a voice note as raw AAC (ADTS), mono, written frame by frame, so a recording cut off by a dead battery still
 * plays up to where it stopped, with the platform's echo cancellation and noise suppression: Apple's voice
 * processing on iPhone, the voice communication input on Android. Each buffer's peak is worked out on the UI runtime
 * by a WorkletNode and written to shared values, so the live bars move without the JS thread. The peaks are kept to
 * draw the note's waveform once it's sent. A call, an error or the app going to the background pauses it.
 */
const useVoiceRecorder = () => {
  const session = useRef<Session | null>(null)
  // Whether a recording is still wanted, so one let go of while it was starting never starts, or stops at once
  const isWanted = useRef(false)
  // Read through a function, as a release while awaiting changes it
  const isStillWanted = () => isWanted.current
  const starting = useRef<Promise<boolean> | null>(null)
  // The latest peaks for the live bars, oldest first, each 0 to 1
  const recent = useSharedValue<number[]>(Array.from({ length: LIVE_BARS }, () => 0))
  // Every peak since recording began, for the saved waveform
  const peaks = useSharedValue<number[]>([])
  // The loudest peak since recording began, to tell a silent microphone
  const loudest = useSharedValue(0)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  // Time recorded before the last pause, so pausing stops the clock
  const [recordedMs, setRecordedMs] = useState(0)
  const [isPaused, setPaused] = useState(false)

  const release = useCallback(async () => {
    const current = session.current
    session.current = null
    setStartedAt(null)
    setPaused(false)
    peaks.value = []
    if (!current) return
    openRecorders -= 1
    try {
      current.recorder.disconnect()
      await current.context.close()
    } catch (error) {
      console.warn('[VOICE] Could not close the recorder', error)
    } finally {
      // Back to playing, so voice notes and videos play through the speaker
      AudioManager.setSystemOptions({ ios: { category: 'playback', mode: 'default' } })
    }
  }, [peaks])

  const open = useCallback(
    async (output: RecordingOutput) => {
      if ((await AudioManager.requestRecordingPermissions()) !== 'Granted') return false
      // Let go while the prompt was up
      if (!isStillWanted()) return false
      AudioManager.setSystemOptions({
        ios: { category: 'playAndRecord', mode: 'default', options: ['defaultToSpeaker', 'allowBluetoothHFP'] },
      })
      const recorder = new AudioRecorder({ iosVoiceProcessing: true, androidInputPreset: 'voiceCommunication' })
      recorder.enableFileOutput({
        format: FileFormat.Adts,
        preset: FilePreset.Low,
        channelCount: 1,
        directory: FileDirectory.Document,
        subDirectory: output.subDirectory,
        fileName: output.fileName,
        // Written out each second on Android, so little is lost if the phone dies
        androidFlushIntervalMs: 1000,
      })
      const context = new WorkletAudioContext()
      recent.value = Array.from({ length: LIVE_BARS }, () => 0)
      peaks.value = []
      loudest.value = 0
      const meter = new WorkletNode(
        context,
        (samples: Float32Array) => {
          'worklet'
          let peak = 0
          for (let index = 0; index < samples.length; index += 1) {
            const sample = Math.abs(samples[index] ?? 0)
            if (sample > peak) peak = sample
          }
          recent.modify((list) => {
            'worklet'
            list.push(peak)
            list.shift()
            return list
          })
          peaks.modify((list) => {
            'worklet'
            list.push(peak)
            return list
          })
          if (peak > loudest.value) loudest.value = peak
        },
        { domain: 'time-domain', bufferLength: 2048 },
      )
      recorder.connect(context, meter)
      // The graph runs only what reaches its output, so the meter feeds a silent path there
      const silence = context.createGain()
      silence.gain.value = 0
      meter.connect(silence).connect(context.destination)
      session.current = { recorder, context }
      openRecorders += 1
      // A worklet context starts suspended; resuming starts its clock, and with it the meter
      await context.resume()
      const result = await recorder.start()
      if (result.status !== 'success') {
        await release()
        throw new Error(`The recorder didn't start: ${result.message}`)
      }
      // Let go while it was starting
      if (!isStillWanted()) {
        const stopped = await recorder.stop()
        if (stopped.status === 'success') {
          for (const path of stopped.paths) deleteRecording(fileUriOf(path))
        }
        await release()
        return false
      }
      setRecordedMs(0)
      setStartedAt(Date.now())
      return true
    },
    [recent, peaks, loudest, release],
  )

  /** Starts recording, asking for the microphone the first time. False when it won't or needn't start. */
  const start = useCallback(
    (output: RecordingOutput) => {
      if (session.current) return Promise.resolve(true)
      isWanted.current = true
      starting.current ??= open(output).finally(() => {
        starting.current = null
      })
      return starting.current
    },
    [open],
  )

  const pause = useCallback(async () => {
    if (!session.current || isPaused) return
    await session.current.recorder.pause()
    setRecordedMs((before) => before + (startedAt === null ? 0 : Date.now() - startedAt))
    setPaused(true)
  }, [isPaused, startedAt])

  const resume = useCallback(async () => {
    if (!session.current || !isPaused) return
    await session.current.recorder.resume()
    setStartedAt(Date.now())
    setPaused(false)
  }, [isPaused])

  /** Stops and gives the note, or null if none was recorded. Its file is the caller's to delete. */
  const stop = useCallback(async (): Promise<Recording | null> => {
    isWanted.current = false
    await starting.current?.catch(() => false)
    const current = session.current
    if (!current) return null
    const waveform = waveformOf(peaks.value)
    const isSilent = loudest.value < SILENT_PEAK
    try {
      const result = await current.recorder.stop()
      const path = result.status === 'success' ? result.paths[0] : undefined
      if (!path || result.status !== 'success') return null
      const uri = fileUriOf(path)
      return { uri, durationMs: (await recordedLengthOf(uri)).durationMs, waveform, isSilent }
    } finally {
      await release()
    }
  }, [peaks, loudest, release])

  /** Stops and throws the note away, file and all. */
  const cancel = useCallback(async () => {
    const recording = await stop()
    if (recording) deleteRecording(recording.uri)
  }, [stop])

  // A call, a failure, or leaving the app pauses the note, so it never records silence or runs on unseen
  useEffect(() => {
    if (!session.current) return
    AudioManager.observeAudioInterruptions(true)
    const interruption = AudioManager.addSystemEventListener('interruption', (event) => {
      if (event.type === 'began') void pause().catch(() => undefined)
    })
    session.current.recorder.onError((error) => {
      console.error('[VOICE] The recorder failed', error.message)
      void pause().catch(() => undefined)
    })
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void pause().catch(() => undefined)
    })
    return () => {
      interruption.remove()
      appState.remove()
    }
  }, [startedAt, pause])

  // The screen stays on while recording, as locking it leaves the app and so pauses the note
  const isRecordingNow = startedAt !== null && !isPaused
  useEffect(() => {
    if (!isRecordingNow) return
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch((error: unknown) => {
      console.warn('[VOICE] Could not keep the screen on', error)
    })
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG)
    }
  }, [isRecordingNow])

  // Signing out or switching accounts stops it, leaving the file for the draft that points at it
  useEffect(
    () => () => {
      void stop().catch((error: unknown) => {
        console.warn('[VOICE] Could not stop the recorder', error)
      })
    },
    [stop],
  )

  return {
    start,
    pause,
    resume,
    stop,
    cancel,
    recent,
    loudest,
    startedAt,
    recordedMs,
    isPaused,
    isRecording: startedAt !== null,
  }
}

export default useVoiceRecorder
