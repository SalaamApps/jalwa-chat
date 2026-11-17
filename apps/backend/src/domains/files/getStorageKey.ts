// Files are stored by organisation, so an organisation's files can be listed, counted or removed together
const getStorageKey = (organisationId: string, fileId: string): string =>
  `organisations/${organisationId}/files/${fileId}`

export default getStorageKey
