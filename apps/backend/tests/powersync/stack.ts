// Talks to the running compose stack as the app does: the backend's HTTP routes, Mailpit for sign-in codes, and
// PowerSync's sync stream. Start it with `docker compose up -d --build --wait` first. Every sign-in counts towards the
// per-address limit on codes, so run it again on a fresh stack, `docker compose down -v` first, after a few runs.

const API_URL = process.env.STACK_API_URL ?? 'http://localhost:3000'
const POWERSYNC_URL = process.env.STACK_POWERSYNC_URL ?? 'http://localhost:8080'
const MAILPIT_URL = process.env.STACK_MAILPIT_URL ?? 'http://localhost:8025'

// So one stack serves many runs, every name made here is unique to this run
export const unique = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}`

export const api = async <Body = unknown>(method: string, path: string, token?: string, body?: unknown) => {
  const response = await fetch(API_URL + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  if (response.status >= 400) throw new Error(`${method} ${path} answered ${String(response.status)}: ${text}`)
  return (text ? JSON.parse(text) : null) as Body
}

const readCode = async (email: string) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=to:${email}`)).json()) as {
      messages: { ID: string }[]
    }
    const [latest] = search.messages
    if (latest) {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${latest.ID}`)).json()) as { Text: string }
      return message.Text.trim().slice(-6)
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`No code arrived for ${email}`)
}

export const signIn = async (name: string) => {
  const email = `${unique(name)}@example.com`
  await api('POST', '/auth/sign-in-code', undefined, { email })
  const { token, user } = await api<{ token: string; user: { id: string } }>('POST', '/auth/sign-in', undefined, {
    email,
    code: await readCode(email),
  })
  return { token, userId: user.id, email }
}

/**
 * Connects to PowerSync as a device does, with any streams it subscribes to as well as the default ones, and reads up
 * to the first complete checkpoint: the ids of the rows it was sent, by table, and how many buckets it holds.
 */
export const download = async (
  sessionToken: string,
  { subscriptions = [] }: { subscriptions?: { stream: string; parameters: Record<string, string> }[] } = {},
) => {
  const { token } = await api<{ token: string }>('GET', '/sync/token', sessionToken)
  const response = await fetch(`${POWERSYNC_URL}/sync/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Token ${token}` },
    body: JSON.stringify({
      buckets: [],
      include_checksum: true,
      raw_data: true,
      binary_data: false,
      client_id: crypto.randomUUID(),
      parameters: {},
      streams: {
        include_defaults: true,
        subscriptions: subscriptions.map((subscription) => ({ ...subscription, override_priority: null })),
      },
    }),
  })
  if (!response.body) throw new Error('PowerSync sent no stream')

  // Each bucket's rows, as table:id, since a row can be in several buckets and leave only one of them
  const rowsByBucket = new Map<string, Set<string>>()
  let buckets = 0
  let buffered = ''
  const decoder = new TextDecoder()
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffered += decoder.decode(value, { stream: true })
    const lines = buffered.split('\n')
    buffered = lines.pop() ?? ''
    for (const line of lines.filter((text) => text.trim())) {
      const message = JSON.parse(line) as {
        checkpoint?: { buckets: unknown[] }
        data?: { bucket: string; data: { op: string; object_type: string; object_id: string }[] }
        checkpoint_complete?: unknown
        error?: unknown
      }
      if (message.error) throw new Error(`PowerSync refused the connection: ${JSON.stringify(message.error)}`)
      if (message.checkpoint) buckets = message.checkpoint.buckets.length
      // A bucket's history comes in order, so a row taken out of it arrives as a PUT and then a REMOVE
      if (message.data) {
        const bucketRows = rowsByBucket.get(message.data.bucket) ?? new Set()
        rowsByBucket.set(message.data.bucket, bucketRows)
        for (const op of message.data.data) {
          if (op.op === 'PUT') bucketRows.add(`${op.object_type}:${op.object_id}`)
          if (op.op === 'REMOVE') bucketRows.delete(`${op.object_type}:${op.object_id}`)
          if (op.op === 'CLEAR') bucketRows.clear()
        }
      }
      if (message.checkpoint_complete) {
        await reader.cancel()
        const rows = new Map<string, Set<string>>()
        for (const key of new Set([...rowsByBucket.values()].flatMap((bucketRows) => [...bucketRows]))) {
          const [table = '', id = ''] = key.split(':')
          rows.set(table, (rows.get(table) ?? new Set()).add(id))
        }
        return { rows, buckets, has: (table: string, id: string) => rows.get(table)?.has(id) ?? false }
      }
    }
  }
  throw new Error('The stream ended before a checkpoint')
}

/**
 * Downloads as someone until their device holds what the check asks for, or 30 seconds pass, and returns the last
 * download for the test to check. Each person's streams catch up on their own, so a row reaching one person's device
 * says nothing about another's.
 */
export const downloadUntil = async (
  sessionToken: string,
  isDone: (device: Awaited<ReturnType<typeof download>>) => boolean,
  options: Parameters<typeof download>[1] = {},
) => {
  let device = await download(sessionToken, options)
  // shortcut: 30 s, as ten was now and then too short for an admin's workspace bucket on a CI runner (2 runs in 25) but
  // never here; if a run still fails after 30 s, the admin's rows are really late and the cause is in PowerSync
  for (let attempt = 0; attempt < 120 && !isDone(device); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    device = await download(sessionToken, options)
  }
  return device
}

// Writes rows as the app does, through the upload route, one transaction per list of entries
export const upload = async (
  token: string,
  ...transactions: { op: 'PUT' | 'PATCH' | 'DELETE'; type: string; id: string; data?: Record<string, unknown> }[][]
) => {
  const startTxId = Date.now()
  const crud = transactions.flatMap((entries, index) =>
    entries.map((entry) => ({ ...entry, tx_id: startTxId + index })),
  )
  const result = await api<{ rejected: number }>('POST', '/sync/upload', token, {
    schema_version: 1,
    client_id: crypto.randomUUID(),
    crud: crud.map((entry, index) => ({ op_id: index + 1, ...entry })),
  })
  if (result.rejected > 0) throw new Error(`An upload was rejected: ${JSON.stringify(result)}`)
}

/**
 * Waits until a row reaches PowerSync, downloading as someone who reads it, so later checks see every write before
 * it. A check that something is not sent means nothing before the writes have arrived.
 */
export const waitForRow = async (sessionToken: string, table: string, id: string) => {
  const device = await downloadUntil(sessionToken, ($device) => $device.has(table, id))
  if (!device.has(table, id)) throw new Error(`${table} ${id} did not reach PowerSync`)
}

export const waitForRowGone = async (sessionToken: string, table: string, id: string) => {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!(await download(sessionToken)).has(table, id)) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`${table} ${id} did not leave the device`)
}
