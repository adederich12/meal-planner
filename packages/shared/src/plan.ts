import { z } from 'zod';
import { CalendarDateSchema, optionalText } from './common.js';
import { MealSlotSchema } from './enums.js';

/**
 * One planned meal (DESIGN §4.4): a recipe, or a free-text note such as
 * "leftovers" or "eating out". Also the PUT body (full replace).
 */
export const PlanEntryInputSchema = z
  .object({
    date: CalendarDateSchema,
    slot: MealSlotSchema,
    recipeId: z
      .uuid()
      .nullish()
      .transform((v) => v ?? null),
    /** The entry itself when there's no recipe; a short note ("double batch") when there is. */
    label: optionalText(80),
    /** Null means the household size setting. */
    servings: z
      .number()
      .int()
      .min(1)
      .max(100)
      .nullish()
      .transform((n) => n ?? null),
  })
  .superRefine((entry, ctx) => {
    if (entry.recipeId === null && entry.label === null) {
      ctx.addIssue({ code: 'custom', path: ['label'], message: 'Pick a recipe or write a note' });
    }
  });
export type PlanEntryInput = z.input<typeof PlanEntryInputSchema>;

export const PlanEntrySchema = z.object({
  id: z.uuid(),
  date: CalendarDateSchema,
  slot: MealSlotSchema,
  recipe: z
    .object({
      id: z.uuid(),
      name: z.string(),
      /** What the recipe yields as written, for scaling. */
      servings: z.number().int(),
      archivedAt: z.string().nullable(),
    })
    .nullable(),
  label: z.string().nullable(),
  servings: z.number().int().nullable(),
  sortOrder: z.number().int(),
});
export type PlanEntry = z.infer<typeof PlanEntrySchema>;

/** Seven days starting at weekStart, and everything planned in them. */
export const PlanWeekSchema = z.object({
  weekStart: CalendarDateSchema,
  dates: z.array(CalendarDateSchema).length(7),
  entries: z.array(PlanEntrySchema),
});
export type PlanWeek = z.infer<typeof PlanWeekSchema>;

export const CopyWeekResultSchema = z.object({
  copied: z.number().int().nonnegative(),
  /** Entries left out because their recipe has since been archived. */
  skipped: z.number().int().nonnegative(),
});
export type CopyWeekResult = z.infer<typeof CopyWeekResultSchema>;
