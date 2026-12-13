// The sentence a failed request gave, for a toast
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

export default messageOf
