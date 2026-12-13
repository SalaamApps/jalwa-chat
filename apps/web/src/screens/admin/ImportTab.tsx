import { useState } from 'react'
import { slipLinkOf } from '@jalwa/shared/signInSlips'

import request from '../../api/request.ts'
import { readToken } from '../../auth/tokenStorage.ts'
import Button from '../../components/Button.tsx'
import QrCode from '../../components/QrCode.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import { Textarea } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import { API_URL, LINK_URL } from '../../settings.ts'
import { useNavigation } from '../NavigationContext.tsx'

type PreparedRow = {
  line: number
  name: string
  email: string | null
  username: string | null
  role: string
  roomCount: number
  problems: string[]
}

type ImportResult =
  | { line: number; ok: true; slip?: { organisation: string; username: string; password: string } | null }
  | { line: number; ok: false; message: string }

type MemberImport = { id: string; rowCount: number; finishedAt: string | null; results: ImportResult[] }

const EXAMPLE_CSV = `name,email,username,role,guest_until,labels,rooms
Sam Lee,sam@example.com,,member,,,General
Ali Khan,,ali,member,,,General`

const ImportTab = () => {
  const { workspace } = useNavigation()
  const [csv, setCsv] = useState(EXAMPLE_CSV)
  const [preview, setPreview] = useState<PreparedRow[] | null>(null)
  const [memberImport, setMemberImport] = useState<MemberImport | null>(null)
  const { run, busy, error } = useAction()

  const handlePreview = () =>
    run(async () => {
      const { rows } = await request<{ rows: PreparedRow[] }>(`/workspaces/${workspace.id}/imports/preview`, {
        method: 'POST',
        body: { csv },
      })
      setPreview(rows)
    })

  const handleImport = () =>
    run(async () => {
      const { import: started } = await request<{ import: { id: string } }>(`/workspaces/${workspace.id}/imports`, {
        method: 'POST',
        body: { csv },
      })
      setMemberImport({ id: started.id, rowCount: 0, finishedAt: null, results: [] })
      setPreview(null)
    })

  // Each read hands over any new sign-in slips once, so they are kept here as they arrive
  const handleRefresh = (importId: string) =>
    run(async () => {
      const { import: latest } = await request<{ import: MemberImport }>(
        `/workspaces/${workspace.id}/imports/${importId}`,
      )
      setMemberImport((current) => ({
        ...latest,
        results: latest.results.map((result, index) => {
          const earlier = current?.results[index]
          return result.ok && !result.slip && earlier?.ok && earlier.slip ? earlier : result
        }),
      }))
    })

  const handleExport = () =>
    run(async () => {
      const response = await fetch(`${API_URL}/workspaces/${workspace.id}/members.csv`, {
        headers: { Authorization: `Bearer ${readToken() ?? ''}` },
      })
      if (!response.ok) throw new Error(`Could not export (${response.status}).`)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(await response.blob())
      link.download = 'members.csv'
      link.click()
      URL.revokeObjectURL(link.href)
    })

  return (
    <>
      <Section title='Export' description='Everyone in the workspace, in the columns an import reads.'>
        <div>
          <Button busy={busy} onClick={() => void handleExport()}>
            Download members.csv
          </Button>
        </div>
      </Section>
      <Section
        title='Import'
        description='A row with an email sends an invite. A row with a username makes a managed account. Labels and rooms are named, separated by semicolons.'
      >
        <Textarea
          rows={6}
          className='font-mono text-xs'
          value={csv}
          onChange={(event) => {
            setCsv(event.target.value)
          }}
        />
        <ErrorText error={error} />
        <div className='flex gap-2'>
          <Button busy={busy} onClick={() => void handlePreview()}>
            Preview
          </Button>
          <Button variant='primary' busy={busy} onClick={() => void handleImport()}>
            Start import
          </Button>
        </div>
        {preview?.map((row) => (
          <p key={row.line} className={row.problems.length > 0 ? 'text-red-700' : ''}>
            Line {row.line}: {row.name} {row.email ?? `@${row.username ?? ''}`}, {row.role}, {row.roomCount}{' '}
            {row.roomCount === 1 ? 'room' : 'rooms'}
            {row.problems.length > 0 && `. ${row.problems.join(' ')}`}
          </p>
        ))}
        {memberImport && (
          <div className='flex flex-col gap-1 rounded-lg border border-zinc-200 p-3'>
            <p className='font-medium'>
              {memberImport.finishedAt ? `Finished ${formatTime(memberImport.finishedAt)}` : 'Running'},{' '}
              {memberImport.results.length} of {memberImport.rowCount || '?'} rows done
            </p>
            {memberImport.results.map((result) => (
              <div key={result.line} className='flex items-center gap-3'>
                <p className={result.ok ? '' : 'text-red-700'}>
                  Line {result.line}: {result.ok ? 'done' : result.message}
                  {result.ok &&
                    result.slip &&
                    `. Sign in with ${result.slip.organisation}, ${result.slip.username}, ${result.slip.password}`}
                </p>
                {result.ok && result.slip && (
                  <QrCode
                    className='size-24 shrink-0'
                    value={slipLinkOf(result.slip, LINK_URL)}
                    label={`QR code to sign in as ${result.slip.username}`}
                  />
                )}
              </div>
            ))}
            <div>
              <Button busy={busy} onClick={() => void handleRefresh(memberImport.id)}>
                Check progress
              </Button>
            </div>
          </div>
        )}
      </Section>
    </>
  )
}

export default ImportTab
