import { FieldGroup, Host, ListItem, RNHostView, Row, Switch as NativeSwitch, Text as NativeText } from '@expo/ui'
import { type ReactNode, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import Icon, { type IconName } from './Icon.tsx'
// No extension, so Metro picks the .android.tsx files on Android
import NativePickerRow, { NativePickerMenu } from './NativePickerRow'
import toggleRowModifiers from './toggleRowModifiers'
import useTheme from '../theme/useTheme.ts'

export type SettingRow = (
  | { type: 'toggle'; key: string; label: string; value: boolean; onChange: (value: boolean) => void }
  | {
      type: 'picker'
      key: string
      label: string
      value: string
      options: { label: string; value: string }[]
      onChange: (value: string) => void
    }
  | { type: 'link'; key: string; label: string; detail?: string; destructive?: boolean; onPress?: () => void }
) & {
  icon?: IconName
  // In place of the usual grey, such as a label's dot in its own colour
  iconColor?: string
}

export type SettingSection = { key: string; title?: string; footer?: string; rows: SettingRow[] }

type Props = {
  sections: SettingSection[]
  // Scrolls away with the list, such as a room's name and picture
  header?: ReactNode
}

// SwiftUI and Compose rows take React Native content only through a host view
const SettingIcon = ({ row }: { row: SettingRow }) => {
  const theme = useTheme()
  if (!row.icon) return null
  const isDestructive = row.type === 'link' && row.destructive
  return (
    <RNHostView matchContents>
      <Icon name={row.icon} size={22} color={isDestructive ? theme.danger : (row.iconColor ?? theme.textMuted)} />
    </RNHostView>
  )
}

/**
 * A settings-like screen in the platform's own controls: SwiftUI's grouped list on iPhone and Jetpack Compose on
 * Android, from expo-ui's universal components. Rows are switches, pickers, or links with a detail.
 */
const SettingsView = ({ sections, header }: Props) => {
  const theme = useTheme()
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null)
  return (
    <View style={styles.flex}>
      <Host style={styles.flex} colorScheme={theme.isDark ? 'dark' : 'light'}>
        <FieldGroup>
          {header && (
            <FieldGroup.Section>
              <FieldGroup.SectionHeader>
                <RNHostView matchContents={{ vertical: true }}>
                  <View>{header}</View>
                </RNHostView>
              </FieldGroup.SectionHeader>
            </FieldGroup.Section>
          )}
          {sections.map((section) => (
            <FieldGroup.Section key={section.key} title={section.title}>
              {section.rows.map((row) => {
                // On Android the field group styles only its own ListItem as a full row and pads anything else, so
                // switches and pickers are ListItems there too, and the whole row takes the tap and the ripple
                if (row.type === 'toggle' && Platform.OS === 'android') {
                  return (
                    <ListItem
                      key={row.key}
                      leading={<SettingIcon row={row} />}
                      trailing={<NativeSwitch value={row.value} onValueChange={row.onChange} />}
                      modifiers={toggleRowModifiers(row.value, row.onChange)}
                    >
                      {row.label}
                    </ListItem>
                  )
                }
                if (row.type === 'picker' && Platform.OS === 'android') {
                  return (
                    <ListItem
                      key={row.key}
                      leading={<SettingIcon row={row} />}
                      // The current choice, with the menu opening under it
                      supportingText={
                        <NativePickerMenu
                          expanded={openPickerKey === row.key}
                          value={row.value}
                          options={row.options}
                          onChange={row.onChange}
                          onDismiss={() => {
                            setOpenPickerKey(null)
                          }}
                        />
                      }
                      onPress={() => {
                        setOpenPickerKey(row.key)
                      }}
                    >
                      {row.label}
                    </ListItem>
                  )
                }
                // SwiftUI's own toggle and menu picker rows, which don't highlight, as in iOS Settings
                if (row.type === 'toggle') {
                  return (
                    <Row key={row.key} alignment='center' spacing={14}>
                      <SettingIcon row={row} />
                      <NativeSwitch label={row.label} value={row.value} onValueChange={row.onChange} />
                    </Row>
                  )
                }
                if (row.type === 'picker') {
                  return (
                    <Row key={row.key} alignment='center' spacing={14}>
                      <SettingIcon row={row} />
                      <NativePickerRow
                        label={row.label}
                        value={row.value}
                        options={row.options}
                        onChange={row.onChange}
                      />
                    </Row>
                  )
                }
                return (
                  <ListItem
                    key={row.key}
                    leading={<SettingIcon row={row} />}
                    // iOS draws a plain string at full size and in the label colour, so it gets its own smaller grey text
                    supportingText={
                      Platform.OS === 'ios' && row.detail ? (
                        <NativeText textStyle={{ fontSize: 15, color: theme.textMuted }}>{row.detail}</NativeText>
                      ) : (
                        row.detail
                      )
                    }
                    colors={row.destructive ? { contentColor: theme.danger } : undefined}
                    onPress={row.onPress}
                  >
                    {row.label}
                  </ListItem>
                )
              })}
              {section.footer !== undefined && (
                <FieldGroup.SectionFooter>
                  <NativeText>{section.footer}</NativeText>
                </FieldGroup.SectionFooter>
              )}
            </FieldGroup.Section>
          ))}
        </FieldGroup>
      </Host>
    </View>
  )
}

export default SettingsView

const styles = StyleSheet.create({
  flex: { flex: 1 },
})
