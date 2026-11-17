// Role names are the same words at every level: owner, admin and member

export enum OrganisationRole {
  owner = 'owner',
  member = 'member',
}

export enum WorkspaceRole {
  admin = 'admin',
  member = 'member',
}

export enum RoomRole {
  admin = 'admin',
  member = 'member',
}

export enum MemberStatus {
  active = 'active',
  suspended = 'suspended',
}
