// A line in a room's timeline that nobody wrote, such as "Jane joined". On a synced table, so it only grows: the app
// shows nothing for a type it does not know.
export enum RoomEventType {
  memberJoined = 'member_joined',
  memberLeft = 'member_left',
}

export enum MessageRevisionReason {
  edited = 'edited',
  deleted = 'deleted',
  expired = 'expired',
}
