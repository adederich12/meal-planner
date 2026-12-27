import { z } from 'zod';
import { CalendarDateSchema } from './common.js';
import { IngredientCategorySchema, MealSlotSchema } from './enums.js';
import { UnitSchema } from './units.js';

/**
 * The shopping list (DESIGN §4.5–4.6). The list is derived from the plan on
 * every request; only the household's decisions about it are stored.
 */

/**
 * What the household decided about an ingredient this week. One value, not two
 * flags, because "bought it" and "already had it" can't both be true.
 */
export const SHOPPING_MARKS = ['bought', 'have'] as const;
export const ShoppingMarkSchema = z.enum(SHOPPING_MARKS);
export type ShoppingMark = z.infer<typeof ShoppingMarkSchema>;

export const ShoppingAmountSchema = z.object({
  quantity: z.number(),
  unit: UnitSchema,
  /** Ready to show: "2 1/2 cups", "3 cloves". */
  text: z.string(),
});
export type ShoppingAmount = z.infer<typeof ShoppingAmountSchema>;

/** One planned meal's contribution to an item, so the total can be traced. */
export const ShoppingSourceSchema = z.object({
  entryId: z.uuid(),
  date: CalendarDateSchema,
  slot: MealSlotSchema,
  recipeId: z.uuid(),
  recipeName: z.string(),
  /** That meal's scaled amount, or null for "to taste". */
  amountText: z.string().nullable(),
});
export type ShoppingSource = z.infer<typeof ShoppingSourceSchema>;

export const ShoppingItemSchema = z.object({
  ingredientId: z.uuid(),
  name: z.string(),
  category: IngredientCategorySchema,
  isStaple: z.boolean(),
  /**
   * Totals: usually one. More than one when amounts can't be converted into
   * each other (no density or weight-per-item data), e.g. "2 cups" and "300 g".
   */
  amounts: z.array(ShoppingAmountSchema),
  /** Some meal uses it without a measured amount ("salt to taste"). */
  unmeasured: z.boolean(),
  sources: z.array(ShoppingSourceSchema),
  mark: ShoppingMarkSchema.nullable(),
});
export type ShoppingItem = z.infer<typeof ShoppingItemSchema>;

export const ShoppingExtraInputSchema = z.object({
  text: z.string().trim().min(1, 'Required').max(80),
  category: IngredientCategorySchema.default('other'),
  bought: z.boolean().default(false),
});
export type ShoppingExtraInput = z.input<typeof ShoppingExtraInputSchema>;

export const ShoppingExtraSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  category: IngredientCategorySchema,
  bought: z.boolean(),
});
export type ShoppingExtra = z.infer<typeof ShoppingExtraSchema>;

export const ShoppingListSchema = z.object({
  weekStart: CalendarDateSchema,
  dates: z.array(CalendarDateSchema).length(7),
  /** Sorted by store section (walk-through order), then name. Staples included, flagged. */
  items: z.array(ShoppingItemSchema),
  extras: z.array(ShoppingExtraSchema),
  /** Planned meals that are notes ("leftovers") rather than recipes add nothing. */
  recipeMeals: z.number().int().nonnegative(),
});
export type ShoppingList = z.infer<typeof ShoppingListSchema>;

/** What adding the list to Apple Reminders did (DESIGN §4.9). */
export const RemindersExportResultSchema = z.object({
  listName: z.string(),
  added: z.number().int().nonnegative(),
  /** Already in the Reminders list, but the amount had changed or it needed un-ticking. */
  updated: z.number().int().nonnegative(),
});
export type RemindersExportResult = z.infer<typeof RemindersExportResultSchema>;

/** What a check for ticks in Apple Reminders changed on the list (DESIGN §4.9). */
export const RemindersSyncResultSchema = z.object({
  bought: z.number().int().nonnegative(),
  /** Un-ticked in Reminders since the last check, so back to being needed. */
  reopened: z.number().int().nonnegative(),
});
export type RemindersSyncResult = z.infer<typeof RemindersSyncResultSchema>;

export const ShoppingMarkInputSchema = z.object({ mark: ShoppingMarkSchema.nullable() });
export type ShoppingMarkInput = z.infer<typeof ShoppingMarkInputSchema>;
