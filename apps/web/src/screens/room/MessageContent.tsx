import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'

type Props = {
  content: string
  nameOf: (userId: string) => string
}

const TOKEN = /(<@[0-9a-f-]{36}>|<!all>|<!important>)/gi

const Mention = ({ label, strong = false }: { label: string; strong?: boolean }) => (
  <span
    className={`rounded px-0.5 font-medium ${strong ? 'bg-amber-100 text-amber-900' : 'bg-accent-50 text-accent-700'}`}
  >
    {label}
  </span>
)

// A message's text, with mention tokens shown as names
const MessageContent = ({ content, nameOf }: Props) => (
  <p className='break-words whitespace-pre-wrap'>
    {content.split(TOKEN).map((part, index) => {
      if (part === MENTION_ALL) return <Mention key={index} label='@all' />
      if (part === MENTION_IMPORTANT) return <Mention key={index} label='@important' strong />
      if (part.startsWith('<@')) return <Mention key={index} label={`@${nameOf(part.slice(2, -1))}`} />
      return part
    })}
  </p>
)

export default MessageContent
