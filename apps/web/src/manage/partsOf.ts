import { BULK_CHANGE_PEOPLE_MAX } from '@jalwa/shared/limits'

// People chosen for a bulk change, in parts of as many as one request takes, in the order chosen
const partsOf = (userIds: string[]) =>
  Array.from({ length: Math.ceil(userIds.length / BULK_CHANGE_PEOPLE_MAX) }, (_, index) =>
    userIds.slice(index * BULK_CHANGE_PEOPLE_MAX, (index + 1) * BULK_CHANGE_PEOPLE_MAX),
  )

export default partsOf
