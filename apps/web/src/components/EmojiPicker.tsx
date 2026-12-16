import emojiRowsOf from '@jalwa/client/emojiRowsOf'
import { useMemo, useState } from 'react'
import groups from 'unicode-emoji-json/data-by-group.json'

import { Input } from './ui/input.tsx'

const COLUMNS = 9

type Props = {
  onPick: (emoji: string) => void
}

/** Every emoji, by group, with a search by name, as the phone's picker. */
const EmojiPicker = ({ onPick }: Props) => {
  const [search, setSearch] = useState('')
  const rows = useMemo(() => emojiRowsOf(groups, search, COLUMNS), [search])

  return (
    <div className='flex w-80 flex-col gap-2'>
      <Input
        aria-label='Search emoji'
        placeholder='Search emoji'
        value={search}
        onChange={(event) => {
          setSearch(event.target.value)
        }}
      />
      <div className='h-72 overflow-y-auto'>
        {rows.map((row) =>
          row.title ? (
            <p key={row.key} className='px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground'>
              {row.title}
            </p>
          ) : (
            <div key={row.key} className='grid grid-cols-9'>
              {row.emojis.map((emoji) => (
                <button
                  key={emoji}
                  type='button'
                  aria-label={emoji}
                  className='rounded-md p-1 text-xl hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'
                  onClick={() => {
                    onPick(emoji)
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ),
        )}
      </div>
    </div>
  )
}

export default EmojiPicker
