import { Link } from '@tanstack/react-router'

import { Button } from '../components/ui/button.tsx'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../components/ui/empty.tsx'

const NotFound = () => (
  <main className='flex min-h-screen items-center justify-center p-6'>
    <Empty>
      <EmptyHeader>
        <EmptyTitle>There's nothing at this address</EmptyTitle>
        <EmptyDescription>The link may be old, or typed with a mistake.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild>
          <Link to='/'>Open Jalwa</Link>
        </Button>
      </EmptyContent>
    </Empty>
  </main>
)

export default NotFound
