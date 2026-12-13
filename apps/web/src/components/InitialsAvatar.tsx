import initialsOf from '@jalwa/client/initialsOf'
import { cn } from 'cn'

type Props = {
  className?: string
  name: string
  // The colour the initials take, on a pale wash of it. The accent when not given
  color?: string | null
  shape?: 'circle' | 'rounded'
}

// Initials in a circle for people and rooms, or a rounded square for workspaces, as in the phone app. No photos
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
      style={{ color: tint, backgroundColor: `color-mix(in oklab, ${tint} 18%, transparent)` }}
    >
      {initialsOf(name)}
    </span>
  )
}

export default InitialsAvatar
