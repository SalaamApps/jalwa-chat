import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import useRequest from '../components/useRequest.ts'
import formatTime from '../data/formatTime.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'

type PastImport = {
  id: string
  created_at: string
  finished_at: string | null
  created_by_name: string | null
  row_count: number
  ok_count: number
  refused_count: number
}

// The workspace's latest imports, who ran each and how it went, so an admin can see what was brought in before
const PastImports = () => {
  const { workspace } = useWorkspace()
  const { data } = useRequest<{ imports: PastImport[] }>(`/workspaces/${workspace.id}/imports`)

  if (!data || data.imports.length === 0) return null

  return (
    <section className='flex flex-col gap-3'>
      <h2 className='font-semibold'>Past imports</h2>
      <div className='rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead className='max-md:hidden'>By</TableHead>
              <TableHead className='text-right'>People</TableHead>
              <TableHead>How it went</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.imports.map((pastImport) => (
              <TableRow key={pastImport.id}>
                <TableCell>
                  {formatTime(pastImport.created_at)}
                  <span className='block text-muted-foreground md:hidden'>
                    By {pastImport.created_by_name ?? 'someone'}
                  </span>
                </TableCell>
                <TableCell className='max-md:hidden'>{pastImport.created_by_name ?? 'Someone'}</TableCell>
                <TableCell className='text-right'>{pastImport.row_count.toLocaleString()}</TableCell>
                <TableCell className={pastImport.refused_count > 0 ? 'text-destructive' : 'text-muted-foreground'}>
                  {pastImport.finished_at
                    ? `${pastImport.ok_count.toLocaleString()} brought in${pastImport.refused_count > 0 ? `, ${pastImport.refused_count.toLocaleString()} refused` : ''}`
                    : 'Still running'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

export default PastImports
