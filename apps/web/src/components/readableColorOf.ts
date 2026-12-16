// A person's colour as text, pulled towards the text colour so each of colorOfPerson's stays above 4.5:1 on a bubble
const readableColorOf = (color: string) => `color-mix(in oklab, ${color} 70%, var(--foreground))`

export default readableColorOf
