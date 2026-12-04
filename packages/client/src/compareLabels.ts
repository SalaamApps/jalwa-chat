// SQLite would put "Under 10s" before "Under 9s", as it sorts names a letter at a time
const collator = new Intl.Collator(undefined, { numeric: true })

type Ordered = { position: number | null; name: string }

// The order labels and their groups show in: where admins put them, then by name, with numbers in a name in order
const compareLabels = (first: Ordered, second: Ordered) =>
  (first.position ?? 0) - (second.position ?? 0) || collator.compare(first.name, second.name)

export default compareLabels
