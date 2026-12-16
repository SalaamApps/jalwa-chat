import { z } from 'zod'

// What the people table shows, kept in the address so a filtered list can be bookmarked or sent to a colleague
export const PeopleSearchSchema = z.object({
  q: z.string().optional(),
  show: z.enum(['everyone', 'admins', 'guests', 'suspended']).optional(),
  label: z.string().optional(),
  health: z.enum(['no_app', 'notifications_off', 'inactive']).optional(),
  sort: z.enum(['name', 'seen']).optional(),
})

export type PeopleSearch = z.infer<typeof PeopleSearchSchema>
