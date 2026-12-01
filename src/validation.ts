import { z } from "zod"

export const newStudent = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254).toLowerCase(),
})

export const newLesson = z.object({
  studentId: z.number().int().positive(),
  // ISO 8601 with a time zone, e.g. "2027-01-12T16:00:00Z"
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.union([z.literal(30), z.literal(45), z.literal(60)]),
})

export const lessonRange = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
})

export const idParam = z.coerce.number().int().positive()
