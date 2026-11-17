import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('files over HTTP', () => {
  it('should upload a file, post it on a message and download it as another member', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('files-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'files-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const jane = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: created.organisation.id,
      workspaceId: created.workspace.id,
    })
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
          token: ownerToken,
          body: { name: 'Year 7', memberUserIds: [jane.userId] },
        })
      ).json()) as { room: { id: string } }
    ).room

    const body = 'Homework sheet'
    const uploadResponse = await request('POST', '/files', {
      token: ownerToken,
      body: { organisationId: created.organisation.id, contentType: 'text/plain', sizeBytes: body.length },
    })
    expect(uploadResponse.status).toBe(201)
    const { fileId, uploadUrl } = (await uploadResponse.json()) as { fileId: string; uploadUrl: string }

    const earlyPost = await request('POST', `/rooms/${room.id}/messages`, {
      token: ownerToken,
      body: { attachments: [{ storedFileId: fileId, kind: 'file', name: 'homework.txt', contentType: 'text/plain' }] },
    })
    expect(earlyPost.status).toBe(409)
    expect(await earlyPost.json()).toMatchObject({ error: { code: 'file_not_uploaded' } })

    await fetch(uploadUrl, { method: 'PUT', body, headers: { 'content-type': 'text/plain' } })

    const postResponse = await request('POST', `/rooms/${room.id}/messages`, {
      token: ownerToken,
      body: { attachments: [{ storedFileId: fileId, kind: 'file', name: 'homework.txt', contentType: 'text/plain' }] },
    })
    expect(postResponse.status).toBe(201)

    const downloadResponse = await request('GET', `/files/${fileId}/download-url`, { token: jane.token })
    const { url } = (await downloadResponse.json()) as { url: string }
    const download = await fetch(url)
    expect(await download.text()).toBe(body)
    expect(download.headers.get('content-disposition')).toContain('homework.txt')
  })

  it('should refuse a message with neither text nor files', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('files-empty@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'files-empty', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token, body: { name: 'Room' } })
      ).json()) as { room: { id: string } }
    ).room

    const response = await request('POST', `/rooms/${room.id}/messages`, { token, body: {} })

    expect(response.status).toBe(422)
  })

  it('should refuse a file over the size limit', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('files-big@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'files-big', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string } }

    const response = await request('POST', '/files', {
      token,
      body: { organisationId: created.organisation.id, contentType: 'video/mp4', sizeBytes: 200 * 1024 * 1024 },
    })

    expect(response.status).toBe(422)
  })
})
