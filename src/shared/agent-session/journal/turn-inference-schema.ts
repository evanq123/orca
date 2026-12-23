import * as z from 'zod'
export const TurnInferenceSchema = z.object({
  input: z.number().int().nonnegative(),
  output: z.number().int().nonnegative(),
  prefill: z.number().finite().positive().optional(),
  decode: z.number().finite().positive().optional(),
  estimated: z.literal(true).optional()
})
