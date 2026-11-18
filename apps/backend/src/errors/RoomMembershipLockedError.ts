import AppError from './AppError.ts'

class RoomMembershipLockedError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'room_membership_locked',
      'They are in this room through a label, a linked account or the whole workspace, so they cannot be taken out on their own.',
    )
  }
}

export default RoomMembershipLockedError
