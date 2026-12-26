import { z } from 'zod'

// What the people table shows, kept in the address so a filtered list can be bookmarked or sent to a colleague
export const PeopleSearchSchema = z.object({
  q: z.string().optional(),
  // A role is `role:<id>`. An address from before roles had their own, such as show=admins, shows everyone.
  show: z
    .union([z.enum(['everyone', 'guests', 'suspended']), z.templateLiteral(['role:', z.string()])])
    .optional()
    .catch(undefined),
  label: z.string().optional(),
  health: z.enum(['no_app', 'notifications_off', 'inactive']).optional(),
  sort: z.enum(['name', 'seen']).optional(),
})

export type PeopleSearch = z.infer<typeof PeopleSearchSchema>
