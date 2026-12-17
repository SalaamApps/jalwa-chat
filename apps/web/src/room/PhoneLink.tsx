import { Copy, MessageCircle, Phone } from 'lucide-react'
import { toast } from 'sonner'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'

type Props = {
  className?: string
  // As written, such as "+44 7700 900123", and as digits to dial
  text: string
  phone: string
}

/**
 * A phone number in a message, which opens a menu to call it, open it in WhatsApp, or copy it. WhatsApp needs the
 * country code, so it's offered only for a number written with a +.
 */
const PhoneLink = ({ className, text, phone }: Props) => (
  <DropdownMenu>
    <DropdownMenuTrigger className={className}>{text}</DropdownMenuTrigger>
    <DropdownMenuContent align='start'>
      <DropdownMenuLabel>{text}</DropdownMenuLabel>
      <DropdownMenuItem asChild>
        <a href={`tel:${phone}`}>
          <Phone />
          Call
        </a>
      </DropdownMenuItem>
      {phone.startsWith('+') && (
        <DropdownMenuItem asChild>
          <a href={`https://wa.me/${phone.slice(1)}`} target='_blank' rel='noopener noreferrer'>
            <MessageCircle />
            Open in WhatsApp
          </a>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={() => {
          navigator.clipboard.writeText(text).then(
            () => toast.success('Number copied.'),
            (error: unknown) => {
              console.warn('[ROOM] Could not copy the number', error)
            },
          )
        }}
      >
        <Copy />
        Copy the number
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
)

export default PhoneLink
