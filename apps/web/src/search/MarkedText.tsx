import { MATCH_END, MATCH_START } from '@jalwa/client/messageSearch'

// Text with the words a search matched, between the markers the search puts round them, in bold
const MarkedText = ({ text }: { text: string }) =>
  text.split(MATCH_START).map((piece, index) => {
    if (index === 0) return piece
    const [marked = '', rest = ''] = piece.split(MATCH_END)
    return (
      <span key={index}>
        <mark className='bg-transparent font-semibold text-foreground'>{marked}</mark>
        {rest}
      </span>
    )
  })

export default MarkedText
