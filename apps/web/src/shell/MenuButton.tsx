import { Menu } from 'lucide-react'

import { Button } from '../components/ui/button.tsx'
import { useWorkspace } from './WorkspaceContext.tsx'

/** On a phone-sized screen, where the sidebar doesn't fit, the button at the start of a page's header that opens it. */
const MenuButton = () => {
  const { openMenu } = useWorkspace()

  return (
    <Button
      variant='ghost'
      size='icon'
      aria-label='Menu'
      className='-ml-2 shrink-0 md:hidden'
      onClick={(event) => {
        openMenu(event.currentTarget)
      }}
    >
      <Menu />
    </Button>
  )
}

export default MenuButton
