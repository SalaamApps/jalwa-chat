import { RoomSort, SavedSort, TaskSort } from '@jalwa/shared/preferences'

// The orders Settings offers for each list, the default first, alike on both apps
export const ROOM_SORT_CHOICES = [
  { value: RoomSort.recent, label: 'Most recent' },
  { value: RoomSort.name, label: 'Name, A to Z' },
] as const

export const SAVED_SORT_CHOICES = [
  { value: SavedSort.newest, label: 'Newest saved first' },
  { value: SavedSort.oldest, label: 'Oldest saved first' },
] as const

export const TASK_SORT_CHOICES = [
  { value: TaskSort.due, label: 'Due soonest' },
  { value: TaskSort.newest, label: 'Newest first' },
] as const

// The choice a picker's plain string names, or undefined for one not offered
export const sortChoiceOf = <T extends string>(choices: readonly { value: T }[], value: string): T | undefined =>
  choices.find((choice) => choice.value === value)?.value
