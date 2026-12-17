import { cn } from 'cn'

type Props = {
  unread: number
  isMentioned: boolean
  isMarkedUnread: boolean
  isMuted: boolean
}

const Badge = ({ text, isMuted = false }: { text: string; isMuted?: boolean }) => (
  <span
    className={cn(
      'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold',
      isMuted ? 'bg-muted-foreground text-background' : 'bg-primary text-primary-foreground',
    )}
  >
    {text}
  </span>
)

// The unread count, grey while muted, with an @ beside it while an unread message mentions the person, as on the phone
const UnreadBadges = ({ unread, isMentioned, isMarkedUnread, isMuted }: Props) => {
  // A room marked unread by hand has no count, so it shows a dot
  if (unread === 0) {
    return isMarkedUnread ? (
      <span role='img' aria-label='Marked unread' className='size-2.5 rounded-full bg-primary' />
    ) : null
  }

  return (
    <span className='flex gap-1'>
      {isMentioned && <Badge text='@' />}
      <Badge text={unread > 999 ? '999+' : String(unread)} isMuted={isMuted} />
    </span>
  )
}

export default UnreadBadges
