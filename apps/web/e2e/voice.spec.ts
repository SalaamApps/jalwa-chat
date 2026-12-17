import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

// A second of silence, as 16-bit mono PCM, for Chrome to use as its microphone
const silentWavOf = (sampleRate = 16_000) => {
  const dataBytes = sampleRate * 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataBytes, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataBytes, 40)
  return Buffer.concat([header, Buffer.alloc(dataBytes)])
}

const SILENCE_PATH = join(tmpdir(), 'jalwa-silence.wav')
writeFileSync(SILENCE_PATH, silentWavOf())

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${SILENCE_PATH}`,
    ],
  },
})

test.describe('voice notes', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chrome takes a file as its microphone')

  test('should warn when the microphone hears nothing, let another be chosen, and send only when asked', async ({
    page,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'voice')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Maths' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)

    await page.getByRole('button', { name: 'Record a voice note' }).click()
    await expect(page.getByRole('status').getByText('No sound. Check the microphone')).toBeVisible()

    // Another microphone starts the recording again, and is kept for the next one
    await page.getByRole('button', { name: 'Choose the microphone' }).click()
    await page.getByRole('menuitemradio').nth(1).click()
    await page.getByRole('button', { name: 'Choose the microphone' }).click()
    await expect(page.getByRole('menuitemradio').nth(1)).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('status').getByText('No sound. Check the microphone')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send the voice note' })).toBeHidden()
    await page.getByRole('button', { name: 'Send anyway' }).click()
    await expect(page.getByRole('button', { name: 'Play the voice note' })).toBeVisible()
  })
})
