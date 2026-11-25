type Group = { name: string; emojis: { emoji: string; name: string; emoji_version: string }[] }

export type EmojiRow = { key: string; title: string | null; emojis: string[] }

// The newest emoji every supported phone can draw: iOS 16.4 has Emoji 15.0, and newer ones show as empty boxes
const NEWEST_VERSION = 15

/**
 * Emoji in rows for a grid, a heading row before each group. A search keeps the emoji whose name has every word typed,
 * in one group with no heading.
 */
const emojiRowsOf = (groups: Group[], search: string, columns: number): EmojiRow[] => {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = groups.map((group) => ({
    title: group.name,
    emojis: group.emojis
      .filter((emoji) => Number(emoji.emoji_version) <= NEWEST_VERSION)
      .filter((emoji) => words.every((word) => emoji.name.includes(word)))
      .map((emoji) => emoji.emoji),
  }))
  const sections = words.length > 0 ? [{ title: null, emojis: shown.flatMap((group) => group.emojis) }] : shown

  return sections.flatMap((section) => {
    if (section.emojis.length === 0) return []
    const rows: EmojiRow[] = []
    if (section.title) rows.push({ key: `title-${section.title}`, title: section.title, emojis: [] })
    for (let index = 0; index < section.emojis.length; index += columns) {
      const emojis = section.emojis.slice(index, index + columns)
      rows.push({ key: `${section.title ?? 'found'}-${index}`, title: null, emojis })
    }
    return rows
  })
}

export default emojiRowsOf
