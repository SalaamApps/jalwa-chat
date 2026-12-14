// The first emoji of what was typed, such as "👍🏽" from "👍🏽 thanks", or null when it starts with none
const emojiOf = (text: string) => {
  const first = [...new Intl.Segmenter().segment(text.trim())][0]?.segment
  return first && /\p{Extended_Pictographic}/u.test(first) ? first : null
}

export default emojiOf
