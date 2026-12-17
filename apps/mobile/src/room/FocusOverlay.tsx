import { BlurView } from 'expo-blur'
import { useEffect, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import MessageBubble, { type BubbleProps } from './MessageBubble.tsx'
import type { BubbleRect } from './MessageGestures.tsx'
import type { MessageAction, MessageActionId } from '@jalwa/client/messageActionsOf'
import EmojiPicker from '../components/EmojiPicker.tsx'
import Icon, { type IconName } from '../components/Icon.tsx'
import { SETTLE_TIMING } from '../theme/motion.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  bubble: BubbleProps
  // Where the message was on screen; null when a screen reader opened it, which puts it in the middle
  rect: BubbleRect | null
  actions: MessageAction[]
  // Empty where the person may not react
  quickReactions: string[]
  onReact: (emoji: string) => void
  onAction: (id: MessageActionId) => void
  onClose: () => void
}

const REACTION_BAR_HEIGHT = 52

// The phone's icon for each action of @jalwa/client/messageActionsOf
const ICON_BY_ACTION: Record<MessageActionId, IconName> = {
  thread: 'chatbubbles-outline',
  quote: 'arrow-undo-outline',
  copy: 'copy-outline',
  link: 'link-outline',
  edit: 'create-outline',
  save: 'bookmark-outline',
  remind: 'alarm-outline',
  unread: 'mail-unread-outline',
  task: 'checkbox-outline',
  forward: 'arrow-redo-outline',
  select: 'checkmark-circle-outline',
  pin: 'pin-outline',
  info: 'information-circle-outline',
  report: 'flag-outline',
  hide: 'eye-off-outline',
  delete: 'trash-outline',
}

// A saved message's action unsaves it, so its bookmark is filled
const iconOf = (action: MessageAction): IconName =>
  action.id === 'save' && action.label === 'Unsave' ? 'bookmark' : ICON_BY_ACTION[action.id]
const MENU_ROW_HEIGHT = 44
const GAP = 8
const MIN_BUBBLE_HEIGHT = 60

/**
 * The message focus view, from holding a message: the room blurs, the message lifts where it was, with quick reactions
 * above it and what the person may do with it below. It moves only as far as needed for the menu to fit.
 */
const FocusOverlay = ({ bubble, rect: heldAt, actions, quickReactions, onReact, onAction, onClose }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { width: screenWidth, height: screenHeight } = useWindowDimensions()
  const rect = heldAt ?? { x: 0, y: screenHeight / 3, width: screenWidth, height: 120 }
  const [isPicking, setPicking] = useState(false)

  const reactionsHeight = quickReactions.length > 0 ? REACTION_BAR_HEIGHT + GAP : 0
  const minTop = insets.top + reactionsHeight + GAP
  const room = screenHeight - minTop - insets.bottom - GAP * 3
  // On a short screen, such as a phone on its side, the menu scrolls rather than run off the bottom
  const menuHeight = Math.min(actions.length * MENU_ROW_HEIGHT, Math.max(MENU_ROW_HEIGHT * 2, room - MIN_BUBBLE_HEIGHT))
  // A tall message keeps to what fits, scrolling inside, so the menu always shows
  const bubbleHeight = Math.max(MIN_BUBBLE_HEIGHT, Math.min(rect.height, room - menuHeight))
  const maxTop = screenHeight - insets.bottom - menuHeight - bubbleHeight - GAP * 2
  const top = Math.max(minTop, Math.min(rect.y, maxTop))

  const offset = useSharedValue(rect.y - top)
  useEffect(() => {
    offset.value = withTiming(0, SETTLE_TIMING)
  }, [offset])
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }, { scale: 1.02 }] }))
  const side = bubble.isMine ? styles.end : styles.start

  return (
    <Modal
      visible
      transparent
      animationType='fade'
      // Android's modal starts under the status bar unless it draws behind it, which would put the message too low
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <BlurView style={StyleSheet.absoluteFill} intensity={40} tint={theme.isDark ? 'dark' : 'light'} />
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
        accessibilityRole='button'
        accessibilityLabel='Close'
        onPress={onClose}
      />

      {/* Placed over the row it came from, so on a wide screen it stays in the room's pane */}
      {!isPicking && (
        <View
          style={[styles.column, side, { top: top - reactionsHeight, left: rect.x, width: rect.width }]}
          pointerEvents='box-none'
        >
          {quickReactions.length > 0 && (
            <Animated.View
              entering={FadeIn.duration(SETTLE_TIMING.duration)}
              style={[styles.reactionBar, { backgroundColor: theme.surfaceRaised }]}
            >
              {quickReactions.map((emoji) => (
                <Pressable
                  key={emoji}
                  testID={`focus-react-${emoji}`}
                  style={styles.reaction}
                  accessibilityRole='button'
                  accessibilityLabel={`React with ${emoji}`}
                  onPress={() => {
                    onReact(emoji)
                  }}
                >
                  <Text style={styles.reactionText}>{emoji}</Text>
                </Pressable>
              ))}
              <Pressable
                testID='focus-react-more'
                style={[styles.more, { backgroundColor: theme.surface }]}
                accessibilityRole='button'
                accessibilityLabel='React with another emoji'
                onPress={() => {
                  setPicking(true)
                }}
              >
                <Icon name='add' size={20} color={theme.textMuted} />
              </Pressable>
            </Animated.View>
          )}

          <Animated.View style={[lifted, styles.bubble, { maxHeight: bubbleHeight }]}>
            <ScrollView scrollEnabled={bubbleHeight < rect.height} pointerEvents='box-none'>
              <View pointerEvents='none'>
                <MessageBubble {...bubble} isHighlighted={false} />
              </View>
            </ScrollView>
          </Animated.View>

          <ScrollView
            style={[styles.menu, { maxHeight: menuHeight, backgroundColor: theme.surfaceRaised }]}
            scrollEnabled={actions.length * MENU_ROW_HEIGHT > menuHeight}
          >
            {actions.map((action, index) => (
              <Pressable
                key={action.id}
                testID={`focus-action-${action.id}`}
                accessibilityRole='button'
                style={({ pressed }) => [
                  styles.menuRow,
                  index > 0 && { borderTopColor: theme.line, borderTopWidth: StyleSheet.hairlineWidth },
                  pressed && { backgroundColor: theme.pressed },
                ]}
                onPress={() => {
                  onAction(action.id)
                }}
              >
                <Text style={[styles.menuText, { color: action.isDestructive ? theme.danger : theme.text }]}>
                  {action.label}
                </Text>
                <Icon name={iconOf(action)} size={19} color={action.isDestructive ? theme.danger : theme.text} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {isPicking && (
        // Rises above the keyboard while searching
        <KeyboardAvoidingView behavior='padding' style={styles.picker} pointerEvents='box-none'>
          <View style={{ paddingBottom: insets.bottom, backgroundColor: theme.surfaceRaised }}>
            <EmojiPicker
              height={Math.min(screenHeight * 0.5, 420)}
              onPick={(emoji) => {
                onReact(emoji)
              }}
            />
          </View>
        </KeyboardAvoidingView>
      )}
    </Modal>
  )
}

export default FocusOverlay

const styles = StyleSheet.create({
  column: { position: 'absolute', gap: GAP },
  picker: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end' },
  end: { alignItems: 'flex-end' },
  start: { alignItems: 'flex-start' },
  reactionBar: {
    height: REACTION_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    marginHorizontal: 12,
    borderRadius: REACTION_BAR_HEIGHT / 2,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  reaction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  reactionText: { fontSize: 26 },
  more: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  bubble: { alignSelf: 'stretch' },
  menu: {
    width: 240,
    marginHorizontal: 12,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  menuRow: {
    height: MENU_ROW_HEIGHT,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuText: { fontSize: 16 },
})
