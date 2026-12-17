import useActor from '@jalwa/hooks/useActor'
import useUserProfile from '@jalwa/hooks/useUserProfile'
import can from '@jalwa/shared/permissions/can'
import { useRouter } from 'expo-router'
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import AccountSwitcher from './AccountSwitcher.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useSignOut from '../sync/useSignOut.ts'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  visible: boolean
  onClose: () => void
}

// Your avatar's sheet, as in Google's apps: who you are, your other accounts, the admin tools for admins, and everything
// about your settings
const AccountSheet = ({ visible, onClose }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { profile } = useUserProfile(session?.userId ?? '')
  const signOut = useSignOut()
  const router = useRouter()
  const name = profile?.preferred_name ?? profile?.name ?? ''
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const { height } = useWindowDimensions()
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  } as const

  const open = (
    path:
      | '/manage/activity'
      | '/manage/archive'
      | '/manage/labels'
      | '/manage/new-room'
      | '/manage/organisation'
      | '/manage/people'
      | '/manage/reports'
      | '/scheduled'
      | '/settings',
  ) => {
    onClose()
    afterSheetCloses(() => {
      router.push(path)
    })
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      {/* An owner's rows are taller than a small phone, or any phone on its side */}
      <ScrollView style={{ maxHeight: height * 0.8 }} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Avatar name={name} size={64} />
          <Text testID='account-name' style={[styles.name, { color: theme.text }]}>
            {name}
          </Text>
          {profile?.email && <Text style={{ color: theme.textMuted }}>{profile.email}</Text>}
        </View>
        <AccountSwitcher
          onSwitched={onClose}
          onAdd={() => {
            onClose()
            afterSheetCloses(() => {
              router.push('/add-account')
            })
          }}
        />
        {can(actor, 'room.create', workspaceTarget) && (
          <SheetAction
            testID='account-new-room'
            icon='add-circle-outline'
            label='New room'
            onPress={() => {
              open('/manage/new-room')
            }}
          />
        )}
        {can(actor, 'member.list', workspaceTarget) && (
          <SheetAction
            testID='account-manage-people'
            icon='people-outline'
            label='Manage people'
            onPress={() => {
              open('/manage/people')
            }}
          />
        )}
        {can(actor, 'label.manage', workspaceTarget) && (
          <SheetAction
            testID='account-labels'
            icon='pricetags-outline'
            label='Labels'
            onPress={() => {
              open('/manage/labels')
            }}
          />
        )}
        {can(actor, 'archive.read', workspaceTarget) && (
          <SheetAction
            testID='account-archive'
            icon='archive-outline'
            label='Message archive'
            onPress={() => {
              open('/manage/archive')
            }}
          />
        )}
        {can(actor, 'activity.read', workspaceTarget) && (
          <SheetAction
            testID='account-activity'
            icon='reader-outline'
            label='Activity'
            onPress={() => {
              open('/manage/activity')
            }}
          />
        )}
        {can(actor, 'organisation.edit', { type: 'organisation', organisationId: workspace.organisationId }) && (
          <SheetAction
            testID='account-organisation'
            icon='business-outline'
            label='Organisation'
            onPress={() => {
              open('/manage/organisation')
            }}
          />
        )}
        {can(actor, 'organisation.manage_owners', {
          type: 'organisation',
          organisationId: workspace.organisationId,
        }) && (
          <SheetAction
            testID='account-reports'
            icon='flag-outline'
            label='Reported messages'
            onPress={() => {
              open('/manage/reports')
            }}
          />
        )}
        <SheetAction
          testID='account-scheduled'
          icon='time-outline'
          label='Scheduled messages'
          onPress={() => {
            open('/scheduled')
          }}
        />
        <SheetAction
          testID='account-settings'
          icon='settings-outline'
          label='Settings'
          onPress={() => {
            open('/settings')
          }}
        />
        <SheetAction
          testID='account-sign-out'
          icon='log-out-outline'
          label='Sign out'
          onPress={() => {
            onClose()
            // Signing out may ask first, and iOS shows nothing while the sheet is still going away
            afterSheetCloses(() => {
              void signOut()
            })
          }}
        />
      </ScrollView>
    </Sheet>
  )
}

export default AccountSheet

const styles = StyleSheet.create({
  content: { gap: 8 },
  header: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  name: { fontSize: 20, fontWeight: '700', marginTop: 4 },
})
