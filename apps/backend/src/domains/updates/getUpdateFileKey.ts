// Update files are stored once by their SHA-256, so a file that is the same in many updates is uploaded once
const getUpdateFileKey = (sha256Hex: string): string => `updates/${sha256Hex}`

export default getUpdateFileKey
