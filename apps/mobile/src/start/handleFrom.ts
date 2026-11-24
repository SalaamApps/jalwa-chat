// The backend's rule for a handle: 3 to 40 lowercase letters, numbers and dashes
const HANDLE_MAX_LENGTH = 40

// A handle suggested from an organisation's name, such as "St. Mary's School" to "st-marys-school"
const handleFrom = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, HANDLE_MAX_LENGTH)
    .replace(/^-+|-+$/g, '')

export default handleFrom
