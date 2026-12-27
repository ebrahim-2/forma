import { z } from 'zod'

// Only presentational properties. No arbitrary CSS, URLs, HTML, scripts or events.
const color = z.string().regex(/^#[\da-fA-F]{6}$/)
const px = z.number().int().min(0).max(96)
export const refinementSchema = z
  .strictObject({
    element: z.string().regex(/^[a-zA-Z0-9_:.-]{1,150}$/),
    locale: z.string().regex(/^[a-zA-Z-]{2,32}$/),
    theme: z.enum(['light', 'dark']),
    text: z.string().trim().min(1).max(250).optional(),
    style: z
      .strictObject({
        backgroundColor: color.optional(),
        color: color.optional(),
        borderColor: color.optional(),
        borderRadius: px.optional(),
        paddingBlock: px.optional(),
        paddingInline: px.optional(),
        fontSize: px.min(10).optional(),
        fontWeight: z.number().int().min(100).max(900).optional(),
        gap: px.optional(),
        minHeight: z.number().int().min(16).max(200).optional(),
      })
      .optional(),
  })
  .refine((r) => r.text || Object.keys(r.style ?? {}).length, 'Specify a style or a new label')
export type Refinement = z.infer<typeof refinementSchema>
