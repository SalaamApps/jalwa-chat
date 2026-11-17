import { describe, expect, it } from 'vitest'

import createTestStorage from '../../harness/createTestStorage.ts'

const storage = createTestStorage()

describe('createS3Storage', () => {
  it('should take an upload at its signed URL and report its size', async () => {
    const key = `test/${crypto.randomUUID()}`
    const url = await storage.createUploadUrl(key, { contentType: 'text/plain', sizeBytes: 5 })

    const response = await fetch(url, { method: 'PUT', body: 'hello', headers: { 'content-type': 'text/plain' } })

    expect(response.status).toBe(200)
    expect(await storage.findObjectSize(key)).toBe(5)
  })

  it('should answer null for a key with nothing stored', async () => {
    expect(await storage.findObjectSize(`test/${crypto.randomUUID()}`)).toBeNull()
  })

  it('should serve a stored file at its signed download URL, and nothing once deleted', async () => {
    const key = `test/${crypto.randomUUID()}`
    const uploadUrl = await storage.createUploadUrl(key, { contentType: 'text/plain', sizeBytes: 2 })
    await fetch(uploadUrl, { method: 'PUT', body: 'hi', headers: { 'content-type': 'text/plain' } })

    const downloadUrl = await storage.createDownloadUrl(key, { fileName: 'notes.txt', contentType: 'text/plain' })
    const download = await fetch(downloadUrl)
    expect(await download.text()).toBe('hi')

    await storage.deleteObject(key)
    expect(await storage.findObjectSize(key)).toBeNull()
  })

  it('should refuse an upload larger than the size it was signed for', async () => {
    const key = `test/${crypto.randomUUID()}`
    const url = await storage.createUploadUrl(key, { contentType: 'text/plain', sizeBytes: 2 })

    const response = await fetch(url, {
      method: 'PUT',
      body: 'far too long',
      headers: { 'content-type': 'text/plain' },
    })

    expect(response.ok).toBe(false)
  })

  it('should refuse an upload whose type differs from the one it was signed for', async () => {
    const key = `test/${crypto.randomUUID()}`
    const url = await storage.createUploadUrl(key, { contentType: 'image/png', sizeBytes: 6 })

    const response = await fetch(url, { method: 'PUT', body: '<html>', headers: { 'content-type': 'text/html' } })

    expect(response.ok).toBe(false)
    expect(await storage.findObjectSize(key)).toBeNull()
  })
})
