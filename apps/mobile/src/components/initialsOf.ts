// Up to two capital letters from a name's words, for an avatar: "Year 7 Science" gives "Y7", "Mo Rahman" gives "MR"
const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter((word) => /^[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((word) => String.fromCodePoint(word.codePointAt(0) ?? 0).toUpperCase())
    .join('')

export default initialsOf
