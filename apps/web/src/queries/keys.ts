import type { IngredientListQuery, RecipeListQuery } from '@meal-planner/shared';

// One file, because ingredient and recipe mutations invalidate each other's queries.

export const ingredientKeys = {
  all: ['ingredients'] as const,
  list: (query: IngredientListQuery) => [...ingredientKeys.all, 'list', query] as const,
  detail: (id: string) => [...ingredientKeys.all, 'detail', id] as const,
};

export const recipeKeys = {
  all: ['recipes'] as const,
  list: (query: RecipeListQuery) => [...recipeKeys.all, 'list', query] as const,
  detail: (id: string) => [...recipeKeys.all, 'detail', id] as const,
  tags: () => [...recipeKeys.all, 'tags'] as const,
};

export const settingsKeys = {
  all: ['settings'] as const,
};

export const planKeys = {
  all: ['plan'] as const,
  week: (weekStart: string) => [...planKeys.all, 'week', weekStart] as const,
};

/**
 * Under planKeys on purpose: the list is derived from the plan, so anything
 * that invalidates the plan (entries, recipes, settings) refreshes it too.
 */
export const shoppingKeys = {
  all: [...planKeys.all, 'shopping'] as const,
  week: (weekStart: string) => [...shoppingKeys.all, weekStart] as const,
  /** Outside planKeys: refreshing the plan shouldn't also run a Reminders check. */
  remindersSync: (weekStart: string) => ['reminders-sync', weekStart] as const,
};
