import { MaterialSymbols_400Regular } from '@expo-google-fonts/material-symbols/400Regular'
import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled'
import { type AndroidSymbol, type SFSymbol, SymbolView } from 'expo-symbols'
import type { StyleProp, ViewStyle } from 'react-native'

type Props = {
  name: IconName
  size?: number
  color?: string
  style?: StyleProp<ViewStyle>
}

type NativeName = { sf: SFSymbol; md: AndroidSymbol }

// Material Symbols come as an outlined and a filled font; SymbolView takes either as its Android "weight"
const OUTLINED = { name: 'MaterialSymbols_400Regular', font: MaterialSymbols_400Regular }
const FILLED = { name: 'MaterialSymbols_400Regular_Filled', font: MaterialSymbols_400Regular_Filled }

// Loaded once up front (see the root layout): SymbolView loads only the font an icon starts with
export const MATERIAL_SYMBOL_FONTS = { [OUTLINED.name]: OUTLINED.font, [FILLED.name]: FILLED.font }

// Each icon's SF Symbol and Material Symbol. Names follow Ionicons, as the prototype's did, so its screens copy over as they are
export const NATIVE_ICONS = {
  add: { sf: 'plus', md: 'add' },
  'add-circle-outline': { sf: 'plus.circle', md: 'add_circle' },
  'alert-circle': { sf: 'exclamationmark.circle.fill', md: 'error' },
  'archive-outline': { sf: 'archivebox', md: 'inventory_2' },
  'camera-outline': { sf: 'camera', md: 'photo_camera' },
  'image-outline': { sf: 'photo', md: 'image' },
  'school-outline': { sf: 'building.columns', md: 'school' },
  'eye-off-outline': { sf: 'eye.slash', md: 'visibility_off' },
  'ellipsis-horizontal': { sf: 'ellipsis', md: 'more_vert' },
  'happy-outline': { sf: 'face.smiling', md: 'mood' },
  'mail-open-outline': { sf: 'envelope.open', md: 'drafts' },
  'mail-unread-outline': { sf: 'envelope.badge', md: 'mark_email_unread' },
  mic: { sf: 'mic.fill', md: 'mic' },
  notifications: { sf: 'bell.fill', md: 'notifications' },
  'notifications-off-outline': { sf: 'bell.slash', md: 'notifications_off' },
  stop: { sf: 'stop.fill', md: 'stop' },
  'text-outline': { sf: 'keyboard', md: 'keyboard' },
  alarm: { sf: 'alarm.fill', md: 'alarm' },
  'alarm-outline': { sf: 'alarm', md: 'alarm' },
  'arrow-down': { sf: 'arrow.down', md: 'arrow_downward' },
  'arrow-forward': { sf: 'arrow.right', md: 'arrow_forward' },
  'arrow-redo': { sf: 'arrowshape.turn.up.right.fill', md: 'forward' },
  'arrow-redo-outline': { sf: 'arrowshape.turn.up.right', md: 'forward' },
  'arrow-undo': { sf: 'arrowshape.turn.up.left.fill', md: 'reply' },
  'arrow-undo-outline': { sf: 'arrowshape.turn.up.left', md: 'reply' },
  'arrow-up': { sf: 'arrow.up', md: 'arrow_upward' },
  at: { sf: 'at', md: 'alternate_email' },
  attach: { sf: 'paperclip', md: 'attach_file' },
  'backspace-outline': { sf: 'delete.left', md: 'backspace' },
  bookmark: { sf: 'bookmark.fill', md: 'bookmark' },
  'bookmark-outline': { sf: 'bookmark', md: 'bookmark' },
  'business-outline': { sf: 'building.2', md: 'domain' },
  'call-outline': { sf: 'phone', md: 'call' },
  camera: { sf: 'camera', md: 'photo_camera' },
  'camera-reverse': { sf: 'arrow.triangle.2.circlepath.camera', md: 'flip_camera_ios' },
  'chatbubble-outline': { sf: 'bubble.left', md: 'chat_bubble' },
  chatbubbles: { sf: 'bubble.left.and.bubble.right.fill', md: 'forum' },
  'chatbubbles-outline': { sf: 'bubble.left.and.bubble.right', md: 'forum' },
  checkbox: { sf: 'checkmark.square.fill', md: 'check_box' },
  'checkbox-outline': { sf: 'checkmark.square', md: 'check_box' },
  checkmark: { sf: 'checkmark', md: 'check' },
  'checkmark-circle': { sf: 'checkmark.circle.fill', md: 'check_circle' },
  'checkmark-done': { sf: 'checkmark.circle', md: 'done_all' },
  'checkmark-done-filled': { sf: 'checkmark.circle.fill', md: 'done_all' },
  'chevron-back': { sf: 'chevron.left', md: 'arrow_back' },
  'chevron-down': { sf: 'chevron.down', md: 'keyboard_arrow_down' },
  'chevron-expand': { sf: 'chevron.up.chevron.down', md: 'unfold_more' },
  'chevron-forward': { sf: 'chevron.right', md: 'chevron_right' },
  'chevron-up': { sf: 'chevron.up', md: 'keyboard_arrow_up' },
  'clipboard-outline': { sf: 'doc.on.clipboard', md: 'content_paste' },
  close: { sf: 'xmark', md: 'close' },
  'close-circle': { sf: 'xmark.circle.fill', md: 'cancel' },
  'code-slash': { sf: 'chevron.left.forwardslash.chevron.right', md: 'code' },
  'copy-outline': { sf: 'doc.on.doc', md: 'content_copy' },
  'create-outline': { sf: 'pencil', md: 'edit' },
  crop: { sf: 'crop', md: 'crop' },
  brush: { sf: 'pencil.tip', md: 'brush' },
  undo: { sf: 'arrow.uturn.backward', md: 'undo' },
  document: { sf: 'doc', md: 'description' },
  'document-attach': { sf: 'doc.text.fill', md: 'assignment' },
  'document-attach-outline': { sf: 'doc.text', md: 'assignment' },
  'document-text': { sf: 'doc.text.fill', md: 'description' },
  ellipse: { sf: 'circle.fill', md: 'circle' },
  'ellipse-outline': { sf: 'circle', md: 'radio_button_unchecked' },
  'eye-off': { sf: 'eye.slash', md: 'visibility_off' },
  'flag-outline': { sf: 'flag', md: 'flag' },
  flash: { sf: 'bolt.fill', md: 'flash_on' },
  'flash-off': { sf: 'bolt.slash', md: 'flash_off' },
  'id-card-outline': { sf: 'person.text.rectangle', md: 'badge' },
  images: { sf: 'photo.on.rectangle', md: 'photo_library' },
  'information-circle': { sf: 'info.circle.fill', md: 'info' },
  'information-circle-outline': { sf: 'info.circle', md: 'info' },
  'lock-closed': { sf: 'lock.fill', md: 'lock' },
  'mail-outline': { sf: 'envelope', md: 'mail' },
  'megaphone-outline': { sf: 'megaphone', md: 'campaign' },
  'notifications-off': { sf: 'bell.slash', md: 'notifications_off' },
  options: { sf: 'slider.horizontal.3', md: 'tune' },
  pause: { sf: 'pause.fill', md: 'pause' },
  'people-circle-outline': { sf: 'person.2.badge.gearshape', md: 'manage_accounts' },
  person: { sf: 'person.fill', md: 'person' },
  'person-outline': { sf: 'person', md: 'person' },
  'person-remove-outline': { sf: 'person.badge.minus', md: 'person_remove' },
  'phone-portrait-outline': { sf: 'iphone', md: 'smartphone' },
  pin: { sf: 'pin.fill', md: 'keep' },
  'pin-outline': { sf: 'pin', md: 'keep' },
  play: { sf: 'play.fill', md: 'play_arrow' },
  'qr-code-outline': { sf: 'qrcode', md: 'qr_code' },
  'radio-button-off': { sf: 'circle', md: 'radio_button_unchecked' },
  'radio-button-on': { sf: 'largecircle.fill.circle', md: 'radio_button_checked' },
  'scan-outline': { sf: 'qrcode.viewfinder', md: 'qr_code_scanner' },
  search: { sf: 'magnifyingglass', md: 'search' },
  send: { sf: 'paperplane.fill', md: 'send' },
  'stats-chart': { sf: 'chart.bar', md: 'bar_chart' },
  'stop-circle-outline': { sf: 'stop.circle', md: 'stop_circle' },
  time: { sf: 'clock.fill', md: 'schedule' },
  'reader-outline': { sf: 'list.bullet.rectangle', md: 'receipt_long' },
  'time-outline': { sf: 'clock', md: 'schedule' },
  'timer-outline': { sf: 'timer', md: 'timer' },
  'trash-outline': { sf: 'trash', md: 'delete' },
  videocam: { sf: 'video.fill', md: 'videocam' },
  'arrow-up-circle-outline': { sf: 'arrow.up.circle', md: 'arrow_circle_up' },
  'flask-outline': { sf: 'flask', md: 'science' },
  calendar: { sf: 'calendar.badge.plus', md: 'event' },
  'calendar-outline': { sf: 'calendar', md: 'calendar_month' },
  'checkmark-circle-outline': { sf: 'checkmark.circle', md: 'check_circle' },
  'contrast-outline': { sf: 'circle.lefthalf.filled', md: 'contrast' },
  'download-outline': { sf: 'square.and.arrow.down', md: 'download' },
  'exit-outline': { sf: 'rectangle.portrait.and.arrow.right', md: 'logout' },
  'headset-outline': { sf: 'headphones', md: 'headset_mic' },
  'hourglass-outline': { sf: 'hourglass', md: 'hourglass_empty' },
  'images-outline': { sf: 'photo.on.rectangle', md: 'photo_library' },
  'key-outline': { sf: 'key', md: 'key' },
  faceid: { sf: 'faceid', md: 'face' },
  'finger-print': { sf: 'touchid', md: 'fingerprint' },
  'link-outline': { sf: 'link', md: 'link' },
  'location-outline': { sf: 'mappin.and.ellipse', md: 'location_on' },
  'lock-closed-outline': { sf: 'lock', md: 'lock' },
  'log-out-outline': { sf: 'rectangle.portrait.and.arrow.right', md: 'logout' },
  'moon-outline': { sf: 'moon', md: 'bedtime' },
  'notifications-outline': { sf: 'bell', md: 'notifications' },
  'options-outline': { sf: 'slider.horizontal.3', md: 'tune' },
  'pause-circle-outline': { sf: 'pause.circle', md: 'pause_circle' },
  'people-outline': { sf: 'person.2', md: 'group' },
  'person-add-outline': { sf: 'person.badge.plus', md: 'person_add' },
  'pricetags-outline': { sf: 'tag', md: 'sell' },
  'print-outline': { sf: 'printer', md: 'print' },
  'settings-outline': { sf: 'gearshape', md: 'settings' },
  'share-outline': { sf: 'square.and.arrow.up', md: 'ios_share' },
  'swap-vertical-outline': { sf: 'arrow.up.arrow.down', md: 'swap_vert' },
  'swap-horizontal-outline': { sf: 'arrow.left.arrow.right', md: 'swap_horiz' },
} as const satisfies Record<string, NativeName>

export type IconName = keyof typeof NATIVE_ICONS

// SF Symbols on iPhone and Material Symbols on Android, so each phone looks like itself (docs/architecture/mobile/overview.md)
const Icon = ({ name, size = 24, color, style }: Props) => {
  const { sf, md }: NativeName = NATIVE_ICONS[name]

  return (
    <SymbolView
      // Decorative: the control around an icon carries the words, or a symbol's name would be read out before them
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      name={{ ios: sf, android: md }}
      // Filled on Android where iOS fills it, so states such as saved or selected show on both
      weight={{ ios: 'regular', android: sf.includes('.fill') ? FILLED : OUTLINED }}
      size={size}
      tintColor={color}
      style={style}
    />
  )
}

export default Icon
