// Which rows a projection recomputes: one room, optionally for some people, or some people across a workspace
export type ProjectionScope = { roomId: string; userIds?: string[] } | { workspaceId: string; userIds: string[] }
