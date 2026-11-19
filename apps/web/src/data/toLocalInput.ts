// A timestamp as a datetime-local input's value, in the person's own time
const toLocalInput = (value: string | null) => {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  return new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 16)
}

export default toLocalInput
