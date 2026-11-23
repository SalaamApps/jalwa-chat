// Small real files for seeded attachments, so the app can show, play and open them in end-to-end tests

// A 1×1 blue PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

// A second of silence as 8 kHz, 8-bit mono WAV
const makeSilentWav = (seconds: number) => {
  const sampleRate = 8000
  const dataBytes = sampleRate * seconds
  const wav = Buffer.alloc(44 + dataBytes, 0x80)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataBytes, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate, 28)
  wav.writeUInt16LE(1, 32)
  wav.writeUInt16LE(8, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(dataBytes, 40)
  return wav
}

const PDF = Buffer.from(
  [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj',
    'trailer << /Root 1 0 R >>',
    '%%EOF',
  ].join('\n'),
)

export const SAMPLE_IMAGE = { body: PNG, contentType: 'image/png' }
export const SAMPLE_VOICE_NOTE = { body: makeSilentWav(1), contentType: 'audio/wav', durationMs: 1000 }
export const SAMPLE_PDF = { body: PDF, contentType: 'application/pdf' }
