import { labelChangeWordsOf, nextLabelIdsOf, type WorkspaceMember } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import { LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { Label } from '../components/ui/label.tsx'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import { useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'

const NONE = ''

type Props = {
  member: WorkspaceMember
  onChanged: () => void
}

/**
 * A person's people labels, by group: one to pick from a group that takes one, any number from the others. Each change
 * says first what it does to their rooms, as a label can bring someone into many. Kept in step with the phone's.
 */
const PersonLabels = ({ member, onChanged }: Props) => {
  const { workspace } = useNavigation()
  const { peopleLabels, groups } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const name = member.preferred_name ?? member.name ?? 'them'
  const peopleGroups = groups.filter((group) => group.applies_to === LabelAppliesTo.people)
  const inUse = { labels: peopleLabels, groups: peopleGroups }

  const handleChoose = async (labelId: string, isOn: boolean) => {
    const next = nextLabelIdsOf(member.label_ids, { labelId, isOn }, inUse)
    const usable = nextLabelIdsOf(member.label_ids, { labelId, isOn: false }, inUse)
    setSaving(true)
    try {
      const { people } = await request<{ people: { joins: number; leaves: number }[] }>(
        `/workspaces/${workspace.id}/members/bulk`,
        {
          method: 'POST',
          body: {
            userIds: [member.id],
            addLabelIds: isOn ? [labelId] : [],
            removeLabelIds: [...usable, ...(isOn ? [] : [labelId])].filter((id) => !next.includes(id)),
            preview: true,
          },
        },
      )
      const label = peopleLabels.find(($label) => $label.id === labelId)?.name ?? 'the label'
      const isConfirmed = await confirm({
        title: isOn ? `Give ${name} ${label}?` : `Take ${label} off ${name}?`,
        description: `${labelChangeWordsOf(name, people[0] ?? { joins: 0, leaves: 0 })}.`,
        confirmLabel: isOn ? 'Give the label' : 'Take it off',
      })
      if (!isConfirmed) return

      await request(`/workspaces/${workspace.id}/members/${member.id}/labels`, {
        method: 'PUT',
        body: { labelIds: next },
      })
      onChanged()
    } catch (error) {
      toast.error('Couldn’t change the labels', { description: messageOf(error) })
    } finally {
      setSaving(false)
    }
  }

  if (peopleLabels.length === 0) {
    return <p className='text-sm text-muted-foreground'>This workspace has no labels for people yet.</p>
  }

  const sections = [
    ...peopleGroups.map((group) => ({
      id: group.id,
      title: group.name,
      isOneOnly: group.selection === LabelSelection.one,
      labels: peopleLabels.filter((label) => label.group_id === group.id),
    })),
    { id: 'other', title: 'Other labels', isOneOnly: false, labels: peopleLabels.filter((label) => !label.group_id) },
  ].filter((section) => section.labels.length > 0)

  return (
    <div className='grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3'>
      {sections.map((section) => {
        const chosen = section.labels.find((label) => member.label_ids.includes(label.id))
        return (
          <fieldset key={section.id} disabled={saving} className='flex flex-col gap-2 rounded-lg border p-3'>
            <legend className='px-1 text-sm text-muted-foreground'>
              {section.title}
              {section.isOneOnly && ' · one'}
            </legend>
            {section.isOneOnly ? (
              <RadioGroup
                value={chosen?.id ?? NONE}
                onValueChange={(value) => {
                  if (value !== NONE) void handleChoose(value, true)
                  else if (chosen) void handleChoose(chosen.id, false)
                }}
              >
                {section.labels.map((label) => (
                  <Label key={label.id} className='font-normal'>
                    <RadioGroupItem value={label.id} />
                    {label.name}
                  </Label>
                ))}
                <Label className='font-normal text-muted-foreground'>
                  <RadioGroupItem value={NONE} />
                  None
                </Label>
              </RadioGroup>
            ) : (
              section.labels.map((label) => (
                <Label key={label.id} className='font-normal'>
                  <Checkbox
                    checked={member.label_ids.includes(label.id)}
                    onCheckedChange={(checked) => void handleChoose(label.id, checked === true)}
                  />
                  {label.name}
                </Label>
              ))
            )}
          </fieldset>
        )
      })}
    </div>
  )
}

export default PersonLabels
