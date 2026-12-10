import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import {
  addDays,
  MEAL_SLOTS,
  weekDates,
  type CopyWeekResult,
  type PlanEntry,
  type PlanEntryInputSchema,
  type PlanWeek,
} from '@meal-planner/shared';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/client.js';
import { mealPlanEntries, recipes } from '../db/schema.js';
import { BadRequestError, NotFoundError } from '../errors.js';

type EntryData = z.output<typeof PlanEntryInputSchema>;
type EntryRow = typeof mealPlanEntries.$inferSelect;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const recipeColumns = {
  id: recipes.id,
  name: recipes.name,
  servings: recipes.servings,
  archivedAt: recipes.archivedAt,
};

/** The weekly planner (DESIGN §4.4). A week is just seven dates; entries are keyed by date. */
export function createPlanService({ db }: AppDeps) {
  function selectEntries(executor: Db | Tx = db) {
    return executor
      .select({ entry: mealPlanEntries, recipe: recipeColumns })
      .from(mealPlanEntries)
      .leftJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId));
  }

  function week(weekStart: string): PlanWeek {
    const dates = weekDates(weekStart);
    const rows = selectEntries()
      .where(and(gte(mealPlanEntries.date, dates[0]!), lte(mealPlanEntries.date, dates[6]!)))
      .orderBy(
        asc(mealPlanEntries.date),
        asc(mealPlanEntries.sortOrder),
        asc(mealPlanEntries.createdAt),
      )
      .all();
    const entries = rows
      .map(({ entry, recipe }) => toApi(entry, recipe))
      // Breakfast before lunch before dinner, whatever order they were added in.
      .sort((a, b) =>
        a.date === b.date ? MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot) : 0,
      );
    return { weekStart, dates, entries };
  }

  function getEntry(id: string): PlanEntry {
    const row = selectEntries().where(eq(mealPlanEntries.id, id)).get();
    if (!row) throw new NotFoundError('Plan entry', id);
    return toApi(row.entry, row.recipe);
  }

  function create(data: EntryData): PlanEntry {
    const id = db.transaction((tx) => {
      checkRecipe(tx, data.recipeId);
      return tx
        .insert(mealPlanEntries)
        .values({ ...data, sortOrder: nextSortOrder(tx, data.date, data.slot) })
        .returning({ id: mealPlanEntries.id })
        .get().id;
    });
    return getEntry(id);
  }

  function replace(id: string, data: EntryData): PlanEntry {
    db.transaction((tx) => {
      const existing = tx.select().from(mealPlanEntries).where(eq(mealPlanEntries.id, id)).get();
      if (!existing) throw new NotFoundError('Plan entry', id);
      // An archived recipe can stay on an entry that already has it, but can't be newly chosen.
      if (data.recipeId !== existing.recipeId) checkRecipe(tx, data.recipeId);
      const moved = data.date !== existing.date || data.slot !== existing.slot;
      tx.update(mealPlanEntries)
        .set({
          ...data,
          sortOrder: moved ? nextSortOrder(tx, data.date, data.slot) : existing.sortOrder,
        })
        .where(eq(mealPlanEntries.id, id))
        .run();
    });
    return getEntry(id);
  }

  /** Plan entries are the household's own notes, so removing one really removes it. */
  function remove(id: string): void {
    const deleted = db.delete(mealPlanEntries).where(eq(mealPlanEntries.id, id)).run();
    if (deleted.changes === 0) throw new NotFoundError('Plan entry', id);
  }

  /**
   * Copies the previous week's entries into this week, same weekday and slot.
   * Adds to whatever is already planned. Entries for archived recipes are skipped.
   */
  function copyPreviousWeek(weekStart: string): CopyWeekResult {
    const source = weekDates(addDays(weekStart, -7));
    return db.transaction((tx) => {
      const rows = selectEntries(tx)
        .where(and(gte(mealPlanEntries.date, source[0]!), lte(mealPlanEntries.date, source[6]!)))
        .orderBy(asc(mealPlanEntries.date), asc(mealPlanEntries.sortOrder))
        .all();
      let copied = 0;
      let skipped = 0;
      for (const { entry, recipe } of rows) {
        if (recipe?.archivedAt) {
          skipped++;
          continue;
        }
        const date = addDays(entry.date, 7);
        tx.insert(mealPlanEntries)
          .values({
            date,
            slot: entry.slot,
            recipeId: entry.recipeId,
            label: entry.label,
            servings: entry.servings,
            sortOrder: nextSortOrder(tx, date, entry.slot),
          })
          .run();
        copied++;
      }
      return { copied, skipped };
    });
  }

  return { week, getEntry, create, replace, remove, copyPreviousWeek };
}

export type PlanService = ReturnType<typeof createPlanService>;

function checkRecipe(tx: Tx, recipeId: string | null) {
  if (recipeId === null) return;
  const recipe = tx
    .select({ archivedAt: recipes.archivedAt })
    .from(recipes)
    .where(eq(recipes.id, recipeId))
    .get();
  if (!recipe) throw new BadRequestError('UNKNOWN_RECIPE', 'That recipe no longer exists');
  if (recipe.archivedAt) {
    throw new BadRequestError('RECIPE_ARCHIVED', 'That recipe is archived. Restore it to plan it.');
  }
}

function nextSortOrder(tx: Tx, date: string, slot: EntryRow['slot']): number {
  const row = tx
    .select({ max: sql<number | null>`max(${mealPlanEntries.sortOrder})` })
    .from(mealPlanEntries)
    .where(and(eq(mealPlanEntries.date, date), eq(mealPlanEntries.slot, slot)))
    .get();
  return (row?.max ?? -1) + 1;
}

function toApi(
  entry: EntryRow,
  recipe: { id: string; name: string; servings: number; archivedAt: string | null } | null,
): PlanEntry {
  return {
    id: entry.id,
    date: entry.date,
    slot: entry.slot,
    recipe,
    label: entry.label,
    servings: entry.servings,
    sortOrder: entry.sortOrder,
  };
}
