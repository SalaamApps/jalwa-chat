import { Spinner } from '../components/ui/spinner.tsx'

// While the account and its database open
const LoadingScreen = () => (
  <main className='flex min-h-screen items-center justify-center text-muted-foreground'>
    <Spinner className='size-6' aria-label='Loading' />
  </main>
)

export default LoadingScreen
