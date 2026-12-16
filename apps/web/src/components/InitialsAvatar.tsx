import initialsOf from '@jalwa/client/initialsOf'
import { cn } from 'cn'

type Props = {
  className?: string
  name: string
  // The colour the initials take, on a pale wash of it. The accent when not given
  color?: string | null
  shape?: 'circle' | 'rounded'
}

// Initials in a circle for people and rooms, or a rounded square for workspaces, as in the phone app. No photos. A
// label's colour can be any at all, so the initials lean on the text colour and the wash is solid: that keeps them
// above 5:1 for every colour, on any row, in both modes

const InitialsAvatar = ({ className, name, color, shape = 'circle' }: Props) => {
  const tint = color ?? 'var(--primary)'

  return (
    <span
      aria-hidden
      className={cn(
        'flex size-10 shrink-0 items-center justify-center text-sm font-semibold',
        shape === 'circle' ? 'rounded-full' : 'rounded-lg',
        className,
      )}
      style={{
        color: `color-mix(in oklab, ${tint} 35%, var(--foreground))`,
        backgroundColor: `color-mix(in oklab, ${tint} 18%, var(--background))`,
      }}
    >
      {initialsOf(name)}
    </span>
  )
}

export default InitialsAvatar
