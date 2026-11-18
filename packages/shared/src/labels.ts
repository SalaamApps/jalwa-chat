// On synced tables, so these only ever grow. The app shows something neutral for a value it does not know.

// Labels for rooms and labels for people are separate sets, each with its own groups
export enum LabelAppliesTo {
  rooms = 'rooms',
  people = 'people',
}

// Whether a group takes one label per room or person, or several
export enum LabelSelection {
  one = 'one',
  many = 'many',
}

// A label for admins only never reaches a member's device
export enum LabelAudience {
  everyone = 'everyone',
  admins = 'admins',
}

// Who a saved view is shared with
export enum ViewSharedWith {
  nobody = 'nobody',
  admins = 'admins',
  everyone = 'everyone',
}
