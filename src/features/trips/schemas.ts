import { z } from "zod"

export const tripParticipantSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(80, "Name must be 80 characters or fewer"),
  email: z
    .string()
    .trim()
    .transform((s) => s.toLowerCase())
    .refine(
      (s) => s === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),
      "Please enter a valid email address",
    )
    .optional(),
})

export type TripParticipantInput = z.infer<typeof tripParticipantSchema>

export const tripSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    destination: z.string().trim().min(1).max(120),
    startDate: z.string().min(1),
    endDate: z.string().min(1),
    baseCurrency: z
      .string()
      .length(3)
      .transform((s) => s.toUpperCase()),
    participants: z.array(tripParticipantSchema).default([]),
  })
  .refine((d) => d.endDate >= d.startDate, {
    path: ["endDate"],
    message: "End date must be on or after start",
  })
export type TripInput = z.infer<typeof tripSchema>
