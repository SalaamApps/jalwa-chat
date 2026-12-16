// Hex, because Avatar adds an alpha suffix to it
const PERSON_COLORS = ['#e5484d', '#f76b15', '#d97706', '#30a46c', '#12a594', '#0090ff', '#8e4ec6', '#d6409f']

/** Each person keeps one colour, picked from their id, for their avatar and their name over their messages. */
const colorOfPerson = (userId: string) => {
  let sum = 0
  for (let index = 0; index < userId.length; index++) sum += userId.charCodeAt(index)
  return PERSON_COLORS[sum % PERSON_COLORS.length] ?? '#0090ff'
}

export default colorOfPerson
