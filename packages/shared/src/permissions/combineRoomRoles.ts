import { RoomRole } from '../roles.ts'

// A person in a room for several reasons has the strongest role any of them gives
const combineRoomRoles = (roles: readonly RoomRole[]): RoomRole =>
  roles.includes(RoomRole.admin) ? RoomRole.admin : RoomRole.member

export default combineRoomRoles
