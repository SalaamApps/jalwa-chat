import { serve, type ServerType } from '@hono/node-server'
import type { AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'

import createTestApp from '../harness/createTestApp.ts'
import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
const servers: ServerType[] = []

afterAll(() => {
  for (const server of servers) server.close()
})

// Opens a WebSocket to /typing and keeps what arrives
const openSocket = (port: number) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/typing`)
  const received: unknown[] = []
  const closed = new Promise<number>((resolve) => {
    socket.addEventListener('close', (event) => {
      resolve(event.code)
    })
  })
  socket.addEventListener('message', (event) => {
    received.push(JSON.parse(String(event.data)))
  })
  const opened = new Promise<void>((resolve) => {
    socket.addEventListener('open', () => {
      resolve()
    })
  })
  const send = (message: unknown) => {
    socket.send(JSON.stringify(message))
  }
  return { socket, received, closed, opened, send }
}

const waitFor = async (check: () => boolean) => {
  for (let tries = 0; tries < 50 && !check(); tries++) await new Promise((resolve) => setTimeout(resolve, 20))
}

describe('typing over a WebSocket', () => {
  it('should pass typing to others who can read the room, and close a connection with a wrong token', async () => {
    const { app, request, signIn } = createTestApp(testDatabase)
    const server = serve({ fetch: app.fetch, port: 0, websocket: { server: new WebSocketServer({ noServer: true }) } })
    servers.push(server)
    await new Promise((resolve) => server.once('listening', resolve))
    const { port } = server.address() as AddressInfo

    const ownerToken = await signIn('typing-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'typing-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const add = () =>
      addTestMemberOverHttp({
        signIn,
        testDatabase,
        organisationId: created.organisation.id,
        workspaceId: created.workspace.id,
      })
    const jane = await add()
    const olly = await add()
    const { room } = (await (
      await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
        token: ownerToken,
        body: { name: 'Year 7', memberUserIds: [jane.userId] },
      })
    ).json()) as { room: { id: string } }

    const owner = openSocket(port)
    const janeSocket = openSocket(port)
    const ollySocket = openSocket(port)
    const stranger = openSocket(port)
    await Promise.all([owner, janeSocket, ollySocket, stranger].map((socket) => socket.opened))
    owner.send({ type: 'auth', token: ownerToken })
    janeSocket.send({ type: 'auth', token: jane.token })
    ollySocket.send({ type: 'auth', token: olly.token })
    stranger.send({ type: 'auth', token: 'not-a-token' })
    await waitFor(() => [owner, janeSocket, ollySocket].every((socket) => socket.received.length === 1))

    janeSocket.send({ type: 'typing', roomId: room.id })
    await waitFor(() => owner.received.length === 2)

    expect(owner.received).toEqual([{ type: 'ready' }, { type: 'typing', roomId: room.id, userId: jane.userId }])
    expect(janeSocket.received).toEqual([{ type: 'ready' }])
    expect(ollySocket.received).toEqual([{ type: 'ready' }])
    expect(await stranger.closed).toBe(4001)
    for (const socket of [owner, janeSocket, ollySocket]) socket.socket.close()
  })
})
