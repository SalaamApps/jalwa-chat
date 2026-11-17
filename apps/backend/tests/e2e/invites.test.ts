import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('inviting over HTTP', () => {
  it('should email an invite that the person sees and accepts after signing in', async () => {
    const { request, signIn, mailer, runDueJobs } = createTestApp(testDatabase)
    const ownerToken = await signIn('head@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'invites-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }

    const inviteResponse = await request('POST', `/workspaces/${created.workspace.id}/invites`, {
      token: ownerToken,
      body: { email: 'Teacher@Example.com' },
    })
    expect(inviteResponse.status).toBe(201)
    await runDueJobs()
    expect(mailer.findLastTo('teacher@example.com')?.subject).toBe("You're invited to Main on Jalwa")

    const teacherToken = await signIn('teacher@example.com')
    const { invites } = (await (await request('GET', '/me/invites', { token: teacherToken })).json()) as {
      invites: { id: string; workspace_name: string }[]
    }
    expect(invites).toEqual([expect.objectContaining({ workspace_name: 'Main' })])

    const acceptResponse = await request('POST', `/invites/${invites[0]?.id ?? ''}/accept`, { token: teacherToken })
    expect(acceptResponse.status).toBe(200)

    const me = (await (await request('GET', '/me', { token: teacherToken })).json()) as {
      workspaces: { id: string; role: string }[]
    }
    expect(me.workspaces).toEqual([expect.objectContaining({ id: created.workspace.id, role: 'member' })])

    const secondAccept = await request('POST', `/invites/${invites[0]?.id ?? ''}/accept`, { token: teacherToken })
    expect(secondAccept.status).toBe(410)
  })

  it('should answer 409 when inviting someone already in the workspace', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('head2@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'invites-school-2', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }

    const response = await request('POST', `/workspaces/${created.workspace.id}/invites`, {
      token: ownerToken,
      body: { email: 'head2@example.com' },
    })

    expect(response.status).toBe(409)
  })
})
