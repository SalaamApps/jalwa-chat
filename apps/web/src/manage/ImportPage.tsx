import useLabels from '@jalwa/hooks/useLabels'
import { MEMBER_CSV_COLUMNS } from '@jalwa/shared/memberCsv'
import { FileUp } from 'lucide-react'
import { type DragEvent, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import request, { authHeadersOf } from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import { Textarea } from '../components/ui/textarea.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import { API_URL } from '../settings.ts'
import ManagePage from './ManagePage.tsx'
import messageOf from './messageOf.ts'
import PastImports from './PastImports.tsx'
import SlipsDialog, { type NamedSlip, type Slip } from './SlipsDialog.tsx'
import useWorkspaceMembers from './useWorkspaceMembers.ts'

// A row as the backend's preview checks it: who, what it does, and what is wrong with it
type PreparedRow = {
  line: number
  name: string
  email: string | null
  username: string | null
  role: string
  labelIds: string[]
  existingUserId: string | null
  lookedAfterByUserId: string | null
  roomCount: number
  problems: string[]
}

type ImportResult =
  { line: number; ok: true; isExisting?: boolean; slip?: Slip | null } | { line: number; ok: false; message: string }

type ReadImport = { rowCount: number; finishedAt: string | null; results: ImportResult[] }

const POLL_EVERY_MS = 2 * 1000 // 2 secs

// The columns an import reads, without owner, which it reads past, so the template starts with no made-up people
const TEMPLATE = `${MEMBER_CSV_COLUMNS.filter((column) => column !== 'owner').join(',')}\n`

const download = (blob: Blob, fileName: string) => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = fileName
  link.click()
  URL.revokeObjectURL(link.href)
}

/**
 * Brings people in from a CSV file or pasted rows: every line on one page, the ones to fix first with what is wrong,
 * and Bring them in only once every line is right, as the backend refuses a file with any problem. The tab that
 * starts it follows it to the end and shows the slips of new managed accounts, which come only once.
 */
const ImportPage = () => {
  const { workspace } = useNavigation()
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { members } = useWorkspaceMembers(workspace.id)
  const [source, setSource] = useState<{ name: string; csv: string } | null>(null)
  const [isPasting, setIsPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [rows, setRows] = useState<PreparedRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importId, setImportId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ReadImport | null>(null)
  const [slips, setSlips] = useState<NamedSlip[]>([])
  const [pastVersion, setPastVersion] = useState(0)
  const isRunning = importId !== null && !progress?.finishedAt

  // What the file would do, checked again whenever a new copy comes
  useEffect(() => {
    if (!source) return
    let isCurrent = true
    setRows(null)
    setError(null)
    request<{ rows: PreparedRow[] }>(`/workspaces/${workspace.id}/imports/preview`, {
      method: 'POST',
      body: { csv: source.csv },
    }).then(
      (preview) => {
        if (isCurrent) setRows(preview.rows)
      },
      (caught: unknown) => {
        if (isCurrent) setError(messageOf(caught))
      },
    )
    return () => {
      isCurrent = false
    }
  }, [source, workspace.id])

  // Follows the import it started until it finishes, then hands the slips over, which the backend gives only once
  useEffect(() => {
    if (!importId) return
    let isCurrent = true
    let timer: ReturnType<typeof setTimeout> | undefined

    const poll = async () => {
      try {
        const { import: read } = await request<{ import: ReadImport }>(
          `/workspaces/${workspace.id}/imports/${importId}`,
        )
        if (!isCurrent) return
        setProgress(read)
        if (!read.finishedAt) {
          timer = setTimeout(() => void poll(), POLL_EVERY_MS)
          return
        }
        const nameOf = new Map(rows?.map((row) => [row.line, row.name]))
        setSlips(
          read.results.flatMap((result) =>
            result.ok && result.slip ? [{ ...result.slip, name: nameOf.get(result.line) ?? result.slip.username }] : [],
          ),
        )
        setPastVersion((current) => current + 1)
      } catch (caught) {
        if (!isCurrent) return
        toast.error('Couldn’t check on the import', { description: messageOf(caught) })
        timer = setTimeout(() => void poll(), POLL_EVERY_MS)
      }
    }
    void poll()

    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
    // The rows are those of the import started, which can't change while it runs
  }, [importId, workspace.id])

  // Leaving while it runs, or before the slips are kept, would lose them
  useEffect(() => {
    if (!isRunning && slips.length === 0) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isRunning, slips.length])

  const labelNameOf = useMemo(() => new Map(peopleLabels.map((label) => [label.id, label.name])), [peopleLabels])
  const memberNameOf = useMemo(() => new Map(members?.map((member) => [member.id, member.name])), [members])
  const shownRows = useMemo(
    () => rows?.toSorted((first, second) => Number(second.problems.length > 0) - Number(first.problems.length > 0)),
    [rows],
  )
  const toFix = rows?.filter((row) => row.problems.length > 0).length ?? 0
  const invites = rows?.filter((row) => row.email).length ?? 0
  const added = rows?.filter((row) => row.existingUserId).length ?? 0
  const accounts = (rows?.length ?? 0) - invites - added
  const hasLookedAfter = rows?.some((row) => row.lookedAfterByUserId) ?? false

  const readFile = async (file: File) => {
    setImportId(null)
    setProgress(null)
    setSource({ name: file.name, csv: await file.text() })
  }

  const handleDrop = (event: DragEvent) => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file) void readFile(file)
  }

  const handleStart = async () => {
    if (!source) return
    try {
      const started = await request<{ import: { id: string } }>(`/workspaces/${workspace.id}/imports`, {
        method: 'POST',
        body: { csv: source.csv },
      })
      setImportId(started.import.id)
    } catch (caught) {
      toast.error('Couldn’t start the import', { description: messageOf(caught) })
    }
  }

  const handleExport = async () => {
    try {
      const response = await fetch(`${API_URL}/workspaces/${workspace.id}/members.csv`, { headers: authHeadersOf() })
      if (!response.ok) throw new Error(`Jalwa couldn’t export the people (${String(response.status)}).`)
      download(await response.blob(), `${workspace.name} people.csv`)
    } catch (caught) {
      toast.error('Couldn’t export', { description: messageOf(caught) })
    }
  }

  const refused = progress?.results.filter((result): result is Extract<ImportResult, { ok: false }> => !result.ok) ?? []

  return (
    <ManagePage
      title='Import people'
      description='One person per line. An email address sends an invite; a username makes an account with a sign-in slip, or adds one from another workspace.'
    >
      <div className='flex flex-wrap items-stretch gap-4'>
        <div className='flex flex-1 flex-col justify-center gap-2 text-sm'>
          <button
            type='button'
            className='w-fit text-primary hover:underline'
            onClick={() => {
              download(new Blob([TEMPLATE], { type: 'text/csv' }), 'people template.csv')
            }}
          >
            Download a template
          </button>
          <button type='button' className='w-fit text-primary hover:underline' onClick={() => void handleExport()}>
            Export everyone in {workspace.name}
          </button>
          <button
            type='button'
            className='w-fit text-primary hover:underline'
            onClick={() => {
              setIsPasting(!isPasting)
            }}
          >
            {isPasting ? 'Choose a file instead' : 'Paste rows instead'}
          </button>
        </div>
        {isPasting ? (
          <div className='flex flex-[0_1_420px] flex-col gap-2'>
            <Textarea
              aria-label='Rows to import'
              rows={5}
              className='font-mono text-xs'
              placeholder={TEMPLATE}
              value={pasted}
              onChange={(event) => {
                setPasted(event.target.value)
              }}
            />
            <Button
              variant='outline'
              disabled={!pasted.trim() || isRunning}
              onClick={() => {
                setImportId(null)
                setProgress(null)
                setSource({ name: 'Pasted rows', csv: pasted })
              }}
            >
              Check them
            </Button>
          </div>
        ) : (
          <label
            className='flex flex-[0_1_360px] cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 p-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50'
            onDragOver={(event) => {
              event.preventDefault()
            }}
            onDrop={handleDrop}
          >
            <FileUp className='size-6 text-primary' />
            <span className='flex flex-1 flex-col'>
              <span className='font-medium'>{source?.name ?? 'Choose a CSV file'}</span>
              <span className='text-sm text-muted-foreground'>
                {rows
                  ? `${rows.length.toLocaleString()} lines · drop a new copy here to check again`
                  : 'or drop it here'}
              </span>
            </span>
            <input
              type='file'
              accept='.csv,text/csv'
              className='sr-only'
              disabled={isRunning}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void readFile(file)
                event.target.value = ''
              }}
            />
          </label>
        )}
      </div>

      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}

      {progress && (
        <div role='status' className='rounded-lg border bg-muted/50 p-4 text-sm'>
          {progress.finishedAt
            ? `Done: ${(progress.results.length - refused.length).toLocaleString()} brought in${refused.length > 0 ? `, ${refused.length.toLocaleString()} refused` : ''}.`
            : `Bringing people in… ${progress.results.length.toLocaleString()} of ${progress.rowCount.toLocaleString()}`}
          {refused.length > 0 && (
            <ul className='mt-2 list-disc pl-5 text-destructive'>
              {refused.map((result) => (
                <li key={result.line}>
                  Line {result.line}: {result.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {shownRows && !importId && (
        <>
          <div className='overflow-x-auto rounded-lg border'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className='w-16'>Line</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email or username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Labels</TableHead>
                  {hasLookedAfter && <TableHead>Looked after by</TableHead>}
                  <TableHead className='text-right'>Rooms</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shownRows.map((row) => {
                  const hasProblems = row.problems.length > 0
                  return (
                    <TableRow key={row.line} className={hasProblems ? 'bg-destructive/5' : undefined}>
                      <TableCell className={hasProblems ? 'text-destructive' : 'text-muted-foreground'}>
                        {row.line}
                      </TableCell>
                      <TableCell className='font-medium'>
                        {row.name || '—'}
                        {row.problems.map((problem) => (
                          <span key={problem} className='block font-normal text-destructive'>
                            {problem}
                          </span>
                        ))}
                      </TableCell>
                      <TableCell>
                        {row.email ?? row.username}
                        {row.existingUserId && (
                          <span className='block text-muted-foreground'>From another workspace</span>
                        )}
                      </TableCell>
                      <TableCell>{row.role}</TableCell>
                      <TableCell>{row.labelIds.map((id) => labelNameOf.get(id)).join('; ')}</TableCell>
                      {hasLookedAfter && (
                        <TableCell>{row.lookedAfterByUserId && memberNameOf.get(row.lookedAfterByUserId)}</TableCell>
                      )}
                      <TableCell className='text-right'>{row.roomCount}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <div className='sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background py-3'>
            {toFix > 0 && (
              <span className='font-medium text-destructive'>
                {toFix === 1 ? '1 line to fix' : `${toFix.toLocaleString()} lines to fix`}
              </span>
            )}
            <span className='mr-auto text-muted-foreground'>
              {[
                accounts > 0 && `${accounts.toLocaleString()} new accounts`,
                added > 0 && `${added.toLocaleString()} from other workspaces`,
                invites > 0 && `${invites.toLocaleString()} invites`,
              ]
                .filter(Boolean)
                .join(', ')}
              {toFix > 0 && ' once they’re right'}
            </span>
            <Button disabled={toFix > 0 || rows?.length === 0} onClick={() => void handleStart()}>
              Bring in {rows?.length.toLocaleString()} people
            </Button>
          </div>
        </>
      )}

      <PastImports key={pastVersion} />

      <SlipsDialog
        slips={slips}
        onClose={() => {
          setSlips([])
        }}
      />
    </ManagePage>
  )
}

export default ImportPage
