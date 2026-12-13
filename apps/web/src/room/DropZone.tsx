import { cn } from 'cn'
import { Upload } from 'lucide-react'
import { type DragEvent, type ReactNode, useRef, useState } from 'react'

type Props = {
  className?: string
  isInert?: boolean
  onDrop: (files: File[]) => void
  children: ReactNode
}

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')

/** Takes files dragged in from the computer, saying so while they're held over it. */
const DropZone = ({ className, isInert = false, onDrop, children }: Props) => {
  const [isOver, setOver] = useState(false)
  // Entering a child fires enter before the parent's leave, so count them
  const depth = useRef(0)

  return (
    <div
      className={cn('relative', className)}
      inert={isInert}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return
        depth.current += 1
        setOver(true)
      }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return
        depth.current -= 1
        if (depth.current === 0) setOver(false)
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault()
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth.current = 0
        setOver(false)
        onDrop([...event.dataTransfer.files])
      }}
    >
      {children}
      {isOver && (
        <div className='pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/85 text-primary'>
          <Upload className='size-8' />
          <p className='font-medium'>Drop to send</p>
        </div>
      )}
    </div>
  )
}

export default DropZone
