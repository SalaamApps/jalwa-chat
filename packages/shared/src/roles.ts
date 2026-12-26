// Role names are the same words at every level: owner, admin and member

export enum OrganisationRole {
  owner = 'owner',
  member = 'member',
}

// The role column every workspace membership kept from before roles were rows: admin for a role that reads every room,
// member for any other. App versions from before custom roles decide what to show from it.
export enum WorkspaceRole {
  admin = 'admin',
  member = 'member',
}

// The roles every organisation has, which its owners may change. Their defaults are in permissions/roleActions.ts.
export enum BuiltInRole {
  admin = 'admin',
  manager = 'manager',
  member = 'member',
}

// Whom a role's actions on people reach: everyone in the workspace, or only people they share a room with, and owners
export enum RoleReach {
  workspace = 'workspace',
  sharedRooms = 'shared_rooms',
}

export enum RoomRole {
  admin = 'admin',
  member = 'member',
}

export enum MemberStatus {
  active = 'active',
  suspended = 'suspended',
}
