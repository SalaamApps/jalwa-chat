import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog.tsx'
import type useSignOut from './useSignOut.ts'

type Props = ReturnType<typeof useSignOut>

// Asks before signing out deletes changes that haven't been sent yet
const SignOutDialog = ({ isConfirming, setIsConfirming, signOutNow }: Props) => (
  <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Sign out and lose unsent changes?</AlertDialogTitle>
        <AlertDialogDescription>
          Some changes you made have not been sent yet. Signing out now deletes them from this computer.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Stay signed in</AlertDialogCancel>
        <AlertDialogAction variant='destructive' onClick={() => void signOutNow()}>
          Sign out
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
)

export default SignOutDialog
