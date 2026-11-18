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
  roomDeleted = 'room_deleted',
}

// What the app shows for a file. On a synced table, so it only grows: an unknown kind shows as a plain file.
export enum AttachmentKind {
  image = 'image',
  video = 'video',
  audio = 'audio',
  file = 'file',
}
