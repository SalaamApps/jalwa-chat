// Every enum here is on a synced table, so it only ever grows. The app shows something neutral for a value it does
// not know: an unknown room kind shows as an ordinary room.

export enum RoomKind {
  room = 'room',
  support = 'support',
}

// Who may post. A room where only admins post is a broadcast room.
export enum RoomPostPermission {
  everyone = 'everyone',
  admins = 'admins',
}

// Who is in the room. A workspace room holds everyone in its workspace.
export enum RoomAudience {
  selected = 'selected',
  workspace = 'workspace',
}

// Why a person is in a room. A person can be in a room for several reasons at once.
export enum RoomMemberSource {
  direct = 'direct',
  label = 'label',
  workspace = 'workspace',
  linked = 'linked',
  posted = 'posted',
}

// What someone added to a room can read of what came before. Not stored as such: a source records it as the period
// it gives the room from.
export enum RoomHistory {
  full = 'full',
  fromJoining = 'from_joining',
}
