import usePreferenceChange from '@jalwa/hooks/usePreferenceChange'
import usePreferences, { DEFAULT_QUICK_REACTIONS } from '@jalwa/hooks/usePreferences'
import { QUICK_REACTIONS_MAX } from '@jalwa/shared/limits'
import { ArrowUp, X } from 'lucide-react'
import { type SyntheticEvent, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Input } from '../components/ui/input.tsx'

// The first emoji of what was typed, such as "👍🏽" from "👍🏽 thanks", or null when it starts with none
const emojiOf = (text: string) => {
  const first = [...new Intl.Segmenter().segment(text.trim())][0]?.segment
  return first && /\p{Extended_Pictographic}/u.test(first) ? first : null
}

/**
 * The reactions offered first on a message, as the phone's page has them: moved up, removed, or added. An emoji is
 * typed or pasted, as the web has no picker of its own; every computer has one (Win + . or Ctrl + ⌘ + Space).
 */
const QuickReactionsDialog = ({ userId, onClose }: { userId: string; onClose: () => void }) => {
  const { quickReactions: saved } = usePreferences()
  const change = usePreferenceChange(userId)
  // Kept here, as the saved list comes back a moment after each write, and a quick second click would undo the first
  const [quickReactions, setQuickReactions] = useState(saved)
  const [typed, setTyped] = useState('')
  const emoji = emojiOf(typed)
  const canAdd = quickReactions.length < QUICK_REACTIONS_MAX

  const save = (next: string[]) => {
    setQuickReactions(next.length > 0 ? next : DEFAULT_QUICK_REACTIONS)
    change({ quickReactions: next })
  }
  const handleAdd = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!emoji) return
    if (!quickReactions.includes(emoji)) save([...quickReactions, emoji])
    setTyped('')
  }
  const handleMoveUp = (index: number) => {
    const next = [...quickReactions]
    next.splice(index - 1, 2, quickReactions[index] ?? '', quickReactions[index - 1] ?? '')
    save(next)
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Quick reactions</DialogTitle>
          <DialogDescription>They show first on a message, the first three beside it.</DialogDescription>
        </DialogHeader>
        <ul className='flex flex-col divide-y rounded-lg border'>
          {quickReactions.map((each, index) => (
            <li key={each} className='flex items-center gap-1 px-3 py-1.5'>
              <span className='flex-1 text-xl'>{each}</span>
              {index > 0 && (
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={`Move ${each} up`}
                  onClick={() => {
                    handleMoveUp(index)
                  }}
                >
                  <ArrowUp />
                </Button>
              )}
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={`Remove ${each}`}
                onClick={() => {
                  save(quickReactions.filter((reaction) => reaction !== each))
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
        {canAdd && (
          <form className='flex gap-2' onSubmit={handleAdd}>
            <Input
              aria-label='Add a reaction'
              placeholder='Type or paste an emoji'
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value)
              }}
            />
            <Button type='submit' variant='outline' disabled={!emoji}>
              Add
            </Button>
          </form>
        )}
        <DialogFooter>
          <Button
            variant='ghost'
            onClick={() => {
              save([])
            }}
          >
            Use the usual ones
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default QuickReactionsDialog
