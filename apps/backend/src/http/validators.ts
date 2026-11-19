import { z } from 'zod'

export const NameSchema = z.string().trim().min(1).max(100)

export const ProfileSchema = z.object({
  name: NameSchema.optional(),
  preferredName: NameSchema.nullable().optional(),
  title: NameSchema.nullable().optional(),
})

export const TimeZoneSchema = z.string().refine(
  (timeZone) => {
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone })
      return true
    } catch {
      return false
    }
  },
  { message: 'Not a time zone' },
)

export const HandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'Use 3 to 40 lowercase letters, numbers and dashes')

export const IdSchema = z.uuid()

export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/, 'Use 3 to 32 letters, numbers, dots, dashes and underscores')
