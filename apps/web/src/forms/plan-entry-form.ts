import { z } from 'zod';
import {
  MealSlotSchema,
  PlanEntryInputSchema,
  type MealSlot,
  type PlanEntry,
} from '@meal-planner/shared';
import { validateWith, wholeNumberText } from './fields';

/** A planned meal as the dialog edits it: a recipe (with servings), or just a note. */
export const PlanEntryFormSchema = z
  .object({
    date: z.string(),
    slot: MealSlotSchema,
    mode: z.enum(['recipe', 'note']),
    recipeId: z.string(),
    label: z.string(),
    /** Blank = household size. */
    servings: wholeNumberText('Servings as a whole number'),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'recipe' && !v.recipeId) {
      ctx.addIssue({ code: 'custom', path: ['recipeId'], message: 'Pick a recipe' });
    }
  })
  .transform((v) => ({
    date: v.date,
    slot: v.slot,
    recipeId: v.mode === 'recipe' ? v.recipeId : null,
    label: v.label,
    // A note adds nothing to the shopping list, so it has no servings.
    servings: v.mode === 'recipe' ? v.servings : null,
  }))
  .transform(validateWith(PlanEntryInputSchema));

export type PlanEntryFormValues = z.input<typeof PlanEntryFormSchema>;
export type PlanEntryFormOutput = z.output<typeof PlanEntryFormSchema>;

export function toPlanEntryFormValues(
  entry: PlanEntry | undefined,
  defaults: { date: string; slot: MealSlot },
): PlanEntryFormValues {
  if (!entry) {
    return { ...defaults, mode: 'recipe', recipeId: '', label: '', servings: '' };
  }
  return {
    date: entry.date,
    slot: entry.slot,
    mode: entry.recipe ? 'recipe' : 'note',
    recipeId: entry.recipe?.id ?? '',
    label: entry.label ?? '',
    servings: entry.servings === null ? '' : String(entry.servings),
  };
}
