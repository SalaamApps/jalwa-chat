import { groupWordsOf, type LabelSection, labelSectionsOf, labelWordsOf } from '@jalwa/client/labelSettings'
import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceMember from '@jalwa/hooks/useWorkspaceMember'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import LabelDialog from './LabelDialog.tsx'
import LabelGroupDialog from './LabelGroupDialog.tsx'
import ManagePage from './ManagePage.tsx'
import messageOf from '../components/messageOf.ts'

const NO_GROUPING = 'none'
const UNKNOWN_COLOR = '#a1a1aa'

type Editing = { kind: 'label'; labelId: string | null } | { kind: 'group'; group: LabelGroupRow | null } | null

const sectionTitleOf = (section: LabelSection) => {
  if (section.group) return section.group.archived_at ? `${section.group.name} (archived)` : section.group.name
  return section.appliesTo === LabelAppliesTo.people ? 'People labels in no group' : 'Room labels in no group'
}

type LabelListProps = {
  labels: LabelRow[]
  canManage: (workspaceId: string | null) => boolean
  onOpen: (labelId: string) => void
}

const LabelList = ({ labels, canManage, onOpen }: LabelListProps) => (
  <ul className='flex flex-col divide-y'>
    {labels.map((label) => {
      const words = labelWordsOf(label)
      const content = (
        <>
          <span
            aria-hidden
            className='size-3 shrink-0 rounded-full'
            style={{ backgroundColor: label.color ?? UNKNOWN_COLOR }}
          />
          <span className='min-w-0 flex-1 truncate'>{label.name}</span>
          {words && <span className='text-sm text-muted-foreground'>{words}</span>}
        </>
      )

      return (
        <li key={label.id}>
          {canManage(label.workspace_id) ? (
            <button
              type='button'
              className='flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50'
              onClick={() => {
                onOpen(label.id)
              }}
            >
              {content}
              <ChevronRight className='size-4 text-muted-foreground' />
            </button>
          ) : (
            <div className='flex items-center gap-3 px-4 py-2.5'>{content}</div>
          )}
        </li>
      )
    })}
  </ul>
)

/**
 * The workspace's labels and the organisation's, in their groups, from the synced copy so it stays live. Labels of the
 * whole organisation show to every admin, but only owners can change them. A label or group opens in a dialog.
 */
const LabelsPage = () => {
  const { actor, workspace } = useNavigation()
  const { labels, groups } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { defaultGroupingIds } = useWorkspaceMember({ userId: actor.userId, workspaceId: workspace.id })
  const [editing, setEditing] = useState<Editing>(null)
  const canManageOrganisation = can(actor, 'label.manage_organisation', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })
  const canManage = (workspaceId: string | null) => Boolean(workspaceId) || canManageOrganisation
  const sections = labelSectionsOf(labels, groups)
  const archivedLabels = labels.filter((label) => label.archived_at)
  const roomGroups = groups.filter((group) => group.applies_to === LabelAppliesTo.rooms && !group.archived_at)

  const handleOpenLabel = (labelId: string) => {
    setEditing({ kind: 'label', labelId })
  }

  // The backend takes three, but the room list uses the first
  const handleGrouping = async (groupId: string) => {
    try {
      await request(`/workspaces/${workspace.id}/default-grouping`, {
        method: 'PUT',
        body: { groupIds: groupId === NO_GROUPING ? [] : [groupId] },
      })
    } catch (error) {
      toast.error(messageOf(error))
    }
  }

  return (
    <ManagePage
      title='Labels'
      description='Labels sort people and rooms. A label on a room can bring everyone with a people label into it.'
      actions={
        <>
          <Button
            variant='outline'
            onClick={() => {
              setEditing({ kind: 'group', group: null })
            }}
          >
            New group
          </Button>
          <Button
            onClick={() => {
              setEditing({ kind: 'label', labelId: null })
            }}
          >
            New label
          </Button>
        </>
      }
    >
      <section className='flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4'>
        <div>
          <h2 className='font-semibold'>Group everyone’s room list by</h2>
          <p className='text-sm text-muted-foreground'>Until each person picks their own.</p>
        </div>
        <Select value={defaultGroupingIds[0] ?? NO_GROUPING} onValueChange={(value) => void handleGrouping(value)}>
          <SelectTrigger className='w-56' aria-label='Group everyone’s room list by'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_GROUPING}>Nothing</SelectItem>
            {roomGroups.map((group) => (
              <SelectItem key={group.id} value={group.id}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      {sections.length === 0 && (
        <p className='text-muted-foreground'>No labels yet. Make a group, such as Year group, then labels in it.</p>
      )}
      {sections.map((section) => {
        const { group } = section
        return (
          <section key={section.key} className='rounded-lg border'>
            <header className='flex items-center gap-4 border-b px-4 py-3'>
              <div className='min-w-0 flex-1'>
                <h2 className='font-semibold'>{sectionTitleOf(section)}</h2>
                {group && <p className='text-sm text-muted-foreground'>{groupWordsOf(group)}</p>}
              </div>
              {group && canManage(group.workspace_id) && (
                <Button
                  variant='ghost'
                  size='sm'
                  onClick={() => {
                    setEditing({ kind: 'group', group })
                  }}
                >
                  Edit group
                </Button>
              )}
            </header>
            {section.labels.length === 0 ? (
              <p className='px-4 py-3 text-sm text-muted-foreground'>No labels in this group yet.</p>
            ) : (
              <LabelList labels={section.labels} canManage={canManage} onOpen={handleOpenLabel} />
            )}
          </section>
        )
      })}
      {archivedLabels.length > 0 && (
        <section className='rounded-lg border'>
          <header className='border-b px-4 py-3'>
            <h2 className='font-semibold'>Archived labels</h2>
            <p className='text-sm text-muted-foreground'>Hidden everywhere. Open one to restore it.</p>
          </header>
          <LabelList labels={archivedLabels} canManage={canManage} onOpen={handleOpenLabel} />
        </section>
      )}

      {editing?.kind === 'label' && (
        <LabelDialog
          labelId={editing.labelId}
          groups={groups}
          canManageOrganisation={canManageOrganisation}
          onClose={() => {
            setEditing(null)
          }}
        />
      )}
      {editing?.kind === 'group' && (
        <LabelGroupDialog
          group={editing.group}
          hasLabels={labels.some((label) => label.group_id === editing.group?.id)}
          canManageOrganisation={canManageOrganisation}
          onClose={() => {
            setEditing(null)
          }}
        />
      )}
    </ManagePage>
  )
}

export default LabelsPage
