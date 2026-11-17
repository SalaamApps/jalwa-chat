// Lower case with accents taken off, so `Café`, `CAFE` and `cafe` match one another
const normaliseWord = (word: string): string => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default normaliseWord
