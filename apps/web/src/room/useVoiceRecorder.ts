import waveformOf from '@jalwa/client/waveformOf'
import { useCallback, useEffect, useRef, useState } from 'react'

export type Recording = { file: File; durationMs: number; waveform: number[] }

// The phone sends m4a, which every device plays; a browser without it records WebM
const TYPES = ['audio/mp4', 'audio/webm']
// How many loudness samples to take from the recording before grouping them into bars
const PEAK_SAMPLES = 512

/**
 * A recording's peaks, from 0 to 1, read from the decoded audio, so the waveform matches the phone's. A file the
 * browser can't decode has none, and shows a flat line.
 */
const peaksOf = async (blob: Blob) => {
  const context = new AudioContext()
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer())
    const samples = audio.getChannelData(0)
    const step = Math.max(1, Math.floor(samples.length / PEAK_SAMPLES))
    const peaks: number[] = []
    for (let start = 0; start < samples.length; start += step) {
      let loudest = 0
      for (let index = start; index < Math.min(samples.length, start + step); index++) {
        loudest = Math.max(loudest, Math.abs(samples[index] ?? 0))
      }
      peaks.push(loudest)
    }
    return { peaks, durationMs: Math.round(audio.duration * 1000) }
  } finally {
    void context.close()
  }
}

/** Records a voice note from the microphone: start, then stop to keep it or cancel to throw it away. */
const useVoiceRecorder = () => {
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const isStarting = useRef(false)
  const isMounted = useRef(true)
  const [isRecording, setRecording] = useState(false)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isRecording) return
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - startedAt.current)
    }, 250)
    return () => {
      clearInterval(timer)
    }
  }, [isRecording])

  const release = () => {
    for (const track of recorder.current?.stream.getTracks() ?? []) track.stop()
    recorder.current = null
    setRecording(false)
    setElapsedMs(0)
  }

  // Leaving the room mid-recording lets go of the microphone
  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      for (const track of recorder.current?.stream.getTracks() ?? []) track.stop()
    }
  }, [])

  const start = useCallback(async () => {
    // A second click while the browser asks for the microphone would start a second recording nothing can stop
    if (recorder.current || isStarting.current) return
    isStarting.current = true
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // The room was left while the browser asked
      if (!isMounted.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type))
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunks.current = []
      media.addEventListener('dataavailable', (event) => {
        chunks.current.push(event.data)
      })
      media.start()
      recorder.current = media
      startedAt.current = Date.now()
      setRecording(true)
    } catch {
      setError('Jalwa can’t use the microphone. Allow it in the browser’s address bar, then try again.')
    } finally {
      isStarting.current = false
    }
  }, [])

  const cancel = useCallback(() => {
    recorder.current?.stop()
    release()
  }, [])

  // The recording so far, as a file to send, or null when it was too short to keep
  const stop = useCallback(async (): Promise<Recording | null> => {
    const media = recorder.current
    if (!media) return null
    const stopped = new Promise((resolve) => {
      media.addEventListener('stop', resolve, { once: true })
    })
    media.stop()
    await stopped
    release()

    const type = media.mimeType.split(';')[0] || 'audio/webm'
    const blob = new Blob(chunks.current, { type })
    if (blob.size === 0) return null
    const extension = type === 'audio/mp4' ? 'm4a' : 'webm'
    const { peaks, durationMs } = await peaksOf(blob).catch(() => ({
      peaks: [],
      durationMs: Date.now() - startedAt.current,
    }))
    return { file: new File([blob], `Voice note.${extension}`, { type }), durationMs, waveform: waveformOf(peaks) }
  }, [])

  return { isRecording, elapsedMs, error, start, stop, cancel }
}

export default useVoiceRecorder
