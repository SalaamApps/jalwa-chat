// A handle from the organisation's name, such as "st-marys" from "St Mary's", until one is typed
const handleOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, 40)

export default handleOf
