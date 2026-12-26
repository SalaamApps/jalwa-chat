import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import cleanUpJob from '../../src/jobs/kinds/cleanUpJob.ts'
import createRecordingMailer from '../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../harness/createRecordingPushSender.ts'
import createTestStorage from '../harness/createTestStorage.ts'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async (handle: string) => {
  const testApp = createTestApp(testDatabase)
  const ownerToken = await testApp.signIn(`${handle}-owner@example.com`)
  const created = (await (
    await testApp.request('POST', '/organisations', {
      token: ownerToken,
      body: { name: 'School', handle, workspace: { name: 'Main', timeZone: 'UTC' } },
    })
  ).json()) as { organisation: { id: string }; workspace: { id: string } }
  const workspacePath = `/workspaces/${created.workspace.id}`
  const choir = (await (
    await testApp.request('POST', '/labels', {
      token: ownerToken,
      body: {
        organisationId: created.organisation.id,
        workspaceId: created.workspace.id,
        name: 'Choir',
        appliesTo: 'people',
        audience: 'everyone',
      },
    })
  ).json()) as { label: { id: string } }
  const { room } = (await (
    await testApp.request('POST', `${workspacePath}/rooms`, { token: ownerToken, body: { name: 'Year 7' } })
  ).json()) as { room: { id: string } }
  await testApp.request('POST', `/rooms/${room.id}/person-labels`, {
    token: ownerToken,
    body: { labelId: choir.label.id },
  })
  return { ...testApp, ownerToken, created, workspacePath, room }
}

describe('member CSV over HTTP', () => {
  it('should preview, import invites and managed accounts with labels, hand over slips once, and export', async () => {
    const { request, ownerToken, workspacePath, room, runDueJobs } = await setUp('csv-school')
    const csv = [
      'name,email,username,role,labels,rooms',
      'Jane Smith,jane.csv@example.com,,admin,,Year 7',
      '"Kid, Sam",,sam.kid,member,Choir,Year 7',
    ].join('\n')

    const preview = (await (
      await request('POST', `${workspacePath}/imports/preview`, { token: ownerToken, body: { csv } })
    ).json()) as {
      rows: { line: number; roomCount: number; problems: string[] }[]
    }
    const started = await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    const { import: memberImport } = (await started.json()) as { import: { id: string } }
    await runDueJobs()
    const read = async () =>
      (
        (await (await request('GET', `${workspacePath}/imports/${memberImport.id}`, { token: ownerToken })).json()) as {
          import: {
            finishedAt: string | null
            results: { line: number; ok: boolean; slip?: { password: string } | null }[]
          }
        }
      ).import
    const first = await read()
    const second = await read()
    const exported = await (await request('GET', `${workspacePath}/members.csv`, { token: ownerToken })).text()

    expect(preview.rows.map((row) => [row.line, row.roomCount, row.problems])).toEqual([
      [2, 1, []],
      [3, 1, []],
    ])
    expect(started.status).toBe(202)
    expect(first.finishedAt).not.toBeNull()
    expect(first.results.map((result) => result.ok)).toEqual([true, true])
    expect(first.results[1]?.slip?.password).toEqual(expect.any(String))
    expect(second.results[1]?.slip).toBeNull()
    // The managed account joined the room its label fills
    const member = await testDatabase.db
      .selectFrom('sync.room_member')
      .innerJoin('sync.organisation_member', 'sync.organisation_member.user_id', 'sync.room_member.user_id')
      .select('sync.room_member.left_at')
      .where('sync.room_member.room_id', '=', room.id)
      .where('sync.organisation_member.username', '=', 'sam.kid')
      .executeTakeFirst()
    expect(member).toEqual({ left_at: null })
    const exportedLines = exported.split('\r\n')
    expect(exportedLines[0]).toBe('name,email,username,role,guest_until,labels,rooms,looked_after_by,owner')
    expect(exportedLines).toContain('"Kid, Sam",,sam.kid,Standard user,,Choir,Year 7,,')
    expect(exportedLines).toContain(',csv-school-owner@example.com,,Admin,,,Year 7,,yes')
  })

  it('should link a managed account to who looks after it, and add one from another workspace', async () => {
    const { request, ownerToken, created, workspacePath, runDueJobs } = await setUp('csv-links')
    const { workspace: other } = (await (
      await request('POST', `/organisations/${created.organisation.id}/workspaces`, {
        token: ownerToken,
        body: { name: 'Other', timeZone: 'UTC' },
      })
    ).json()) as { workspace: { id: string } }
    await request('POST', `/workspaces/${other.id}/managed-accounts`, {
      token: ownerToken,
      body: { name: 'Twin Kid', username: 'twin.kid' },
    })
    const csv = [
      'name,email,username,labels,looked_after_by',
      'New Kid,,new.kid,,csv-links-owner@example.com',
      'Twin Kid,,twin.kid,Choir,',
    ].join('\n')

    const started = await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    const { import: memberImport } = (await started.json()) as { import: { id: string } }
    await runDueJobs()
    const { import: read } = (await (
      await request('GET', `${workspacePath}/imports/${memberImport.id}`, { token: ownerToken })
    ).json()) as { import: { results: { ok: boolean; isExisting?: boolean; slip?: unknown }[] } }
    const { members } = (await (await request('GET', `${workspacePath}/members`, { token: ownerToken })).json()) as {
      members: { id: string; username: string | null; linked_to_user_id: string | null; label_ids: string[] }[]
    }
    const { user: owner } = (await (await request('GET', '/me', { token: ownerToken })).json()) as {
      user: { id: string }
    }
    const { imports } = (await (await request('GET', `${workspacePath}/imports`, { token: ownerToken })).json()) as {
      imports: { id: string; row_count: number; ok_count: number; refused_count: number }[]
    }

    expect(started.status).toBe(202)
    expect(read.results.map((result) => [result.ok, result.isExisting ?? false])).toEqual([
      [true, false],
      [true, true],
    ])
    expect(read.results[1]?.slip).toBeNull()
    expect(members.find((member) => member.username === 'new.kid')?.linked_to_user_id).toBe(owner.id)
    expect(members.find((member) => member.username === 'twin.kid')?.label_ids).toHaveLength(1)
    // Its label comes with the import itself, not a bulk change per line
    const bulkChanges = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('id')
      .where('action', '=', 'member.bulk_change')
      .where('organisation_id', '=', created.organisation.id)
      .execute()
    expect(bulkChanges).toEqual([])
    expect(imports).toEqual([
      expect.objectContaining({ id: memberImport.id, row_count: 2, ok_count: 2, refused_count: 0 }),
    ])
  })

  it('should let a parent with a managed account look after a child’s, named by username both ways', async () => {
    const { request, ownerToken, workspacePath, runDueJobs } = await setUp('csv-managed-parent')
    const made = await request('POST', `${workspacePath}/managed-accounts`, {
      token: ownerToken,
      body: { name: 'Parent Kid', username: 'parent.managed' },
    })
    const { userId: parentId } = (await made.json()) as { userId: string }
    const csv = ['name,email,username,looked_after_by', 'Child Kid,,child.managed,Parent.Managed'].join('\n')

    await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    await runDueJobs()
    const { members } = (await (await request('GET', `${workspacePath}/members`, { token: ownerToken })).json()) as {
      members: { username: string | null; linked_to_user_id: string | null }[]
    }
    const exported = await (await request('GET', `${workspacePath}/members.csv`, { token: ownerToken })).text()

    expect(members.find((member) => member.username === 'child.managed')?.linked_to_user_id).toBe(parentId)
    expect(exported.split('\r\n')).toContain('Child Kid,,child.managed,Standard user,,,,parent.managed,')
  })

  it('should refuse who looks after an account when they can’t', async () => {
    const { request, ownerToken, workspacePath } = await setUp('csv-badlinks')
    const csv = [
      'name,email,username,looked_after_by',
      'Parent,parent@example.com,,csv-badlinks-owner@example.com',
      'Kid,,kid.badlinks,nobody@example.com',
    ].join('\n')

    const response = await request('POST', `${workspacePath}/imports/preview`, { token: ownerToken, body: { csv } })
    const { rows } = (await response.json()) as { rows: { problems: string[] }[] }

    expect(rows.map((row) => row.problems)).toEqual([
      ['Only a managed account is looked after by someone.'],
      ['Nobody in this workspace signs in with the looked-after-by email or username.'],
    ])
  })

  it('should refuse a file with problems, naming each line', async () => {
    const { request, ownerToken, workspacePath } = await setUp('csv-bad')
    const csv = ['name,email,username,labels', 'Twice,a@example.com,,', 'Twice,a@example.com,,', ',,x.y,Nope'].join(
      '\n',
    )

    const response = await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    const body = (await response.json()) as { error: { issues: { path: string; message: string }[] } }

    expect(response.status).toBe(422)
    expect(body.error.issues).toEqual([
      { path: 'line 3', message: 'This person is on an earlier line too.' },
      { path: 'line 4', message: 'Give a name.' },
      { path: 'line 4', message: 'A label is not one for people here.' },
    ])
  })

  it('should refuse a room name two rooms share, rather than pick one', async () => {
    const { request, ownerToken, workspacePath } = await setUp('csv-twins')
    await request('POST', `${workspacePath}/rooms`, { token: ownerToken, body: { name: 'year 7' } })
    const csv = ['name,email,rooms', 'Jane,jane.twins@example.com,Year 7'].join('\n')

    const response = await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    const body = (await response.json()) as { error: { issues: { path: string; message: string }[] } }

    expect(response.status).toBe(422)
    expect(body.error.issues).toEqual([
      { path: 'line 2', message: 'More than one room is called Year 7. Rename one first.' },
    ])
  })

  it('should wipe sign-in slips nobody read within a week of the import', async () => {
    const { ownerToken, workspacePath, request, runDueJobs } = await setUp('csv-slips')
    const csv = ['name,username', 'Kid One,kid.one'].join('\n')
    const { import: memberImport } = (await (
      await request('POST', `${workspacePath}/imports`, { token: ownerToken, body: { csv } })
    ).json()) as { import: { id: string } }
    await runDueJobs()
    await sql`UPDATE app.member_import SET finished_at = now() - interval '8 days' WHERE id = ${memberImport.id}`.execute(
      testDatabase.db,
    )

    await cleanUpJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      {},
    )

    const stored = await testDatabase.db
      .selectFrom('app.member_import')
      .select(['results', 'slips_read_at'])
      .where('id', '=', memberImport.id)
      .executeTakeFirstOrThrow()
    expect(stored.results).toEqual([expect.objectContaining({ ok: true, slip: null })])
    expect(stored.slips_read_at).not.toBeNull()
  })
})
