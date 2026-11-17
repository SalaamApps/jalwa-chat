// Usernames ignore case and surrounding spaces in what people type, so ` Jane.Smith` signs in as `jane.smith`
const normaliseUsername = (username: string): string => username.trim().toLowerCase()

export default normaliseUsername
