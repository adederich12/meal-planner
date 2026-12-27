import { and, asc, count, eq, gte, isNotNull, lte } from 'drizzle-orm';
import type { z } from 'zod';
import {
  shoppingExportLines,
  weekDates,
  type RemindersExportResult,
  type RemindersSyncResult,
  type ShoppingExtra,
  type ShoppingExtraInputSchema,
  type ShoppingList,
  type ShoppingMark,
} from '@meal-planner/shared';
import type { AppDeps } from '../../app.js';
import {
  ingredients,
  mealPlanEntries,
  recipeIngredients,
  recipes,
  remindersSeen,
  shoppingExtras,
  shoppingMarks,
} from '../../db/schema.js';
import { BadRequestError, NotFoundError } from '../../errors.js';
import { createSettingsService } from '../settings.service.js';
import { aggregateLines } from './aggregate.js';
import type { ReminderState, RemindersClient } from './reminders.js';

type ExtraData = z.output<typeof ShoppingExtraInputSchema>;
type ExtraRow = typeof shoppingExtras.$inferSelect;

/**
 * The week's shopping list (DESIGN §4.5–4.6). Derived from the plan on every
 * read; only marks ("bought", "have") and extras are stored, keyed by weekStart.
 */
export function createShoppingService(deps: AppDeps) {
  const { db } = deps;
  const settings = createSettingsService(deps);
  const oneAtATime = createQueue();
  const now = () => (deps.now?.() ?? new Date()).toISOString();

  function week(weekStart: string): ShoppingList {
    const dates = weekDates(weekStart);
    const inWeek = and(gte(mealPlanEntries.date, dates[0]!), lte(mealPlanEntries.date, dates[6]!));
    const { householdSize } = settings.get();

    const rows = db
      .select({
        entryId: mealPlanEntries.id,
        date: mealPlanEntries.date,
        slot: mealPlanEntries.slot,
        plannedServings: mealPlanEntries.servings,
        recipeId: recipes.id,
        recipeName: recipes.name,
        recipeServings: recipes.servings,
        quantity: recipeIngredients.quantity,
        unit: recipeIngredients.unit,
        isOptional: recipeIngredients.isOptional,
        ingredient: {
          id: ingredients.id,
          name: ingredients.name,
          category: ingredients.category,
          countNoun: ingredients.countNoun,
          gramsPerMl: ingredients.gramsPerMl,
          gramsPerEach: ingredients.gramsPerEach,
          isStaple: ingredients.isStaple,
        },
      })
      .from(mealPlanEntries)
      .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
      .innerJoin(recipeIngredients, eq(recipeIngredients.recipeId, recipes.id))
      .innerJoin(ingredients, eq(ingredients.id, recipeIngredients.ingredientId))
      .where(inWeek)
      .all();

    const items = aggregateLines(
      rows.map(({ plannedServings, recipeServings, ...row }) => ({
        ...row,
        factor: (plannedServings ?? householdSize) / recipeServings,
      })),
    );

    const marks = new Map(
      db
        .select({ ingredientId: shoppingMarks.ingredientId, mark: shoppingMarks.mark })
        .from(shoppingMarks)
        .where(eq(shoppingMarks.weekStart, weekStart))
        .all()
        .map((m) => [m.ingredientId, m.mark]),
    );

    // Counted separately: a recipe with no ingredient lines yet still counts as a meal.
    const recipeMeals =
      db
        .select({ n: count() })
        .from(mealPlanEntries)
        .where(and(inWeek, isNotNull(mealPlanEntries.recipeId)))
        .get()?.n ?? 0;

    return {
      weekStart,
      dates,
      items: items.map((item) => ({ ...item, mark: marks.get(item.ingredientId) ?? null })),
      extras: listExtras(weekStart),
      recipeMeals,
    };
  }

  /** Sets or clears (null) this week's mark on an ingredient. */
  function setMark(weekStart: string, ingredientId: string, mark: ShoppingMark | null): void {
    const exists = db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(eq(ingredients.id, ingredientId))
      .get();
    if (!exists) throw new NotFoundError('Ingredient', ingredientId);

    const key = and(
      eq(shoppingMarks.weekStart, weekStart),
      eq(shoppingMarks.ingredientId, ingredientId),
    );
    if (mark === null) {
      db.delete(shoppingMarks).where(key).run();
      return;
    }
    db.insert(shoppingMarks)
      .values({ weekStart, ingredientId, mark })
      .onConflictDoUpdate({
        target: [shoppingMarks.weekStart, shoppingMarks.ingredientId],
        set: { mark, updatedAt: now() },
      })
      .run();
  }

  function listExtras(weekStart: string): ShoppingExtra[] {
    return db
      .select()
      .from(shoppingExtras)
      .where(eq(shoppingExtras.weekStart, weekStart))
      .orderBy(asc(shoppingExtras.createdAt))
      .all()
      .map(extraToApi);
  }

  function getExtra(id: string): ShoppingExtra {
    const row = db.select().from(shoppingExtras).where(eq(shoppingExtras.id, id)).get();
    if (!row) throw new NotFoundError('Shopping extra', id);
    return extraToApi(row);
  }

  function addExtra(weekStart: string, data: ExtraData): ShoppingExtra {
    const row = db
      .insert(shoppingExtras)
      .values({
        weekStart,
        text: data.text,
        category: data.category,
        boughtAt: data.bought ? now() : null,
      })
      .returning()
      .get();
    return extraToApi(row);
  }

  function replaceExtra(id: string, data: ExtraData): ShoppingExtra {
    const existing = getExtra(id);
    db.update(shoppingExtras)
      .set({
        text: data.text,
        category: data.category,
        // Keep the original time if it was already bought.
        ...(data.bought !== existing.bought && { boughtAt: data.bought ? now() : null }),
      })
      .where(eq(shoppingExtras.id, id))
      .run();
    return getExtra(id);
  }

  function removeExtra(id: string): void {
    const deleted = db.delete(shoppingExtras).where(eq(shoppingExtras.id, id)).run();
    if (deleted.changes === 0) throw new NotFoundError('Shopping extra', id);
  }

  /**
   * Adds what's left to buy to a Reminders list for the week (DESIGN §4.9).
   * Picks up ticks first, so something just bought isn't sent back as needed.
   */
  const exportToReminders = (weekStart: string): Promise<RemindersExportResult> =>
    oneAtATime(async () => {
      const reminders = requireReminders();
      const listName = remindersListName(weekDates(weekStart));
      if (shoppingExportLines(week(weekStart)).length === 0) {
        throw new BadRequestError('NOTHING_TO_BUY', 'There’s nothing left to buy on this list');
      }
      applyTicks(weekStart, await reminders.read(listName));

      const lines = shoppingExportLines(week(weekStart));
      if (lines.length === 0) return { listName, added: 0, updated: 0 };
      const result = await reminders.add(listName, lines);
      saveSeen(
        weekStart,
        lines.map((l) => ({ title: l.title, completed: false })),
      );
      return { listName, ...result };
    });

  /** Marks what's been ticked in Reminders as bought. Does nothing for a week never exported. */
  const syncFromReminders = (weekStart: string): Promise<RemindersSyncResult> =>
    oneAtATime(async () => {
      const reminders = requireReminders();
      if (loadSeen(weekStart).size === 0) return { bought: 0, reopened: 0 };
      return applyTicks(weekStart, await reminders.read(remindersListName(weekDates(weekStart))));
    });

  function requireReminders(): RemindersClient {
    if (deps.reminders) return deps.reminders;
    throw new BadRequestError(
      'REMINDERS_UNAVAILABLE',
      'Reminders only works when the app is running on a Mac',
    );
  }

  /**
   * Applies only what changed in Reminders since the last look. Comparing with
   * the list's own marks instead would undo a correction made in the app: an
   * item un-ticked here would be marked bought again on the next sync.
   */
  function applyTicks(weekStart: string, states: ReminderState[]): RemindersSyncResult {
    const current = new Map<string, boolean>();
    for (const { title, completed } of states) {
      const key = title.toLowerCase();
      // The same title twice counts as bought once both are ticked.
      current.set(key, completed && (current.get(key) ?? true));
    }

    const seen = loadSeen(weekStart);
    const list = week(weekStart);
    const result = { bought: 0, reopened: 0 };
    db.transaction(() => {
      for (const [title, completed] of current) {
        if (completed === (seen.get(title) ?? false)) continue;
        // "Already have it" is a separate decision, so a tick leaves it alone.
        const from = completed ? null : 'bought';
        const items = list.items.filter((i) => i.name.toLowerCase() === title && i.mark === from);
        const extras = list.extras.filter(
          (e) => e.text.toLowerCase() === title && e.bought !== completed,
        );
        for (const i of items) setMark(weekStart, i.ingredientId, completed ? 'bought' : null);
        for (const e of extras) replaceExtra(e.id, { ...e, bought: completed });
        result[completed ? 'bought' : 'reopened'] += items.length + extras.length;
      }
      saveSeen(
        weekStart,
        [...current].map(([title, completed]) => ({ title, completed })),
      );
    });
    return result;
  }

  function loadSeen(weekStart: string): Map<string, boolean> {
    const rows = db
      .select()
      .from(remindersSeen)
      .where(eq(remindersSeen.weekStart, weekStart))
      .all();
    return new Map(rows.map((r) => [r.title, r.completed]));
  }

  function saveSeen(weekStart: string, states: ReminderState[]): void {
    for (const { title, completed } of states) {
      db.insert(remindersSeen)
        .values({ weekStart, title: title.toLowerCase(), completed })
        .onConflictDoUpdate({
          target: [remindersSeen.weekStart, remindersSeen.title],
          set: { completed },
        })
        .run();
    }
  }

  return {
    week,
    setMark,
    addExtra,
    replaceExtra,
    removeExtra,
    exportToReminders,
    syncFromReminders,
  };
}

export type ShoppingService = ReturnType<typeof createShoppingService>;

/**
 * Runs tasks in the order they arrive. Two phones syncing during an export would
 * otherwise read Reminders and save what they saw in the wrong order.
 */
function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = last.then(task);
    last = run.catch(() => undefined);
    return run;
  };
}

/** "Shopping Nov 1 – Nov 7". One list per week, so exporting again finds the same one. */
function remindersListName(dates: string[]): string {
  const day = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  return `Shopping ${day(dates[0]!)} – ${day(dates[6]!)}`;
}

function extraToApi(row: ExtraRow): ShoppingExtra {
  return { id: row.id, text: row.text, category: row.category, bought: row.boughtAt !== null };
}
