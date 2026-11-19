import can from '@jalwa/shared/permissions/can'
import type { Action } from '@jalwa/shared/permissions/actions'
import { useState } from 'react'

import ArchiveTab from './ArchiveTab.tsx'
import ImportTab from './ImportTab.tsx'
import InvitesTab from './InvitesTab.tsx'
import LabelsTab from './LabelsTab.tsx'
import MembersTab from './MembersTab.tsx'
import WorkspaceTab from './WorkspaceTab.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import { useNavigation } from '../NavigationContext.tsx'

const TABS = [
  { id: 'people', label: 'People', action: 'member.list', Tab: MembersTab },
  { id: 'invites', label: 'Invites', action: 'member.invite', Tab: InvitesTab },
  { id: 'labels', label: 'Labels', action: 'label.manage', Tab: LabelsTab },
  { id: 'import', label: 'Import and export', action: 'member.invite', Tab: ImportTab },
  { id: 'archive', label: 'Archive', action: 'archive.read', Tab: ArchiveTab },
  { id: 'workspace', label: 'Workspace', action: 'member.list', Tab: WorkspaceTab },
] as const satisfies { id: string; label: string; action: Action; Tab: () => unknown }[]

const AdminScreen = () => {
  const { actor, workspace } = useNavigation()
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId: workspace.id } as const
  const tabs = TABS.filter((tab) => can(actor, tab.action, target))
  const [tabId, setTabId] = useState<string>(tabs[0]?.id ?? 'people')
  const tab = tabs.find(($tab) => $tab.id === tabId) ?? tabs[0]

  return (
    <>
      <ScreenHeader title='Manage workspace' description={workspace.name}>
        <nav className='flex gap-1'>
          {tabs.map(($tab) => (
            <button
              key={$tab.id}
              className={`h-8 rounded-md px-3 ${$tab.id === tab?.id ? 'bg-accent-100 font-medium text-accent-700' : 'text-zinc-700 hover:bg-zinc-100'}`}
              type='button'
              onClick={() => {
                setTabId($tab.id)
              }}
            >
              {$tab.label}
            </button>
          ))}
        </nav>
      </ScreenHeader>
      <div className='flex-1 overflow-y-auto px-6'>{tab && <tab.Tab key={workspace.id} />}</div>
    </>
  )
}

export default AdminScreen
