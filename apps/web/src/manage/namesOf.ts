// A few people by name, such as "Sam Carter, Ali Hassan and 40 others", for a dialog that changes them all
const SHOWN_NAMES = 3

const namesOf = (names: string[]) => {
  if (names.length <= SHOWN_NAMES) return new Intl.ListFormat('en-GB').format(names)
  const others = names.length - (SHOWN_NAMES - 1)
  return `${names.slice(0, SHOWN_NAMES - 1).join(', ')} and ${others.toLocaleString()} others`
}

export default namesOf
