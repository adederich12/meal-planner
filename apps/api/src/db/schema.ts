/**
 * Database schema (Drizzle). This is the storage model; the API contract lives in
 * @meal-planner/shared and the services map between the two. See docs/DESIGN.md §4.
 *
 * Conventions:
 * - IDs are UUID strings.
 * - Timestamps are UTC ISO-8601 strings; calendar dates are YYYY-MM-DD strings.
 * - Money is stored as integer cents. Quantities are REAL.
 * - Enum columns get a CHECK constraint built from the shared constants.
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import { INGREDIENT_CATEGORIES, MEAL_SLOTS, SHOPPING_MARKS, UNIT_KEYS } from '@meal-planner/shared';

// ---------------------------------------------------------------------------
// Column helpers
// ---------------------------------------------------------------------------

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const nowIso = () => new Date().toISOString();

const createdAt = () => text('created_at').notNull().$defaultFn(nowIso);

const updatedAt = () => text('updated_at').notNull().$defaultFn(nowIso).$onUpdateFn(nowIso);

/** CHECK (column IN ('a', 'b', ...)): SQLite has no enum type. */
function oneOf(column: AnySQLiteColumn, values: readonly string[]): SQL {
  const list = values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ');
  return sql`${column} IN (${sql.raw(list)})`;
}

// ---------------------------------------------------------------------------
// Ingredients (DESIGN §4.2)
// ---------------------------------------------------------------------------

export const ingredients = sqliteTable(
  'ingredients',
  {
    id: id(),
    name: text('name').notNull(),
    category: text('category', { enum: INGREDIENT_CATEGORIES }).notNull(),
    /** Shown with the `each` unit ("clove", "can"). Null means use the name. */
    countNoun: text('count_noun'),
    gramsPerMl: real('grams_per_ml'),
    gramsPerEach: real('grams_per_each'),
    isStaple: integer('is_staple', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: text('archived_at'),
  },
  (t) => [
    uniqueIndex('ingredients_name_unique').on(sql`lower(${t.name})`),
    check('ingredients_category_check', oneOf(t.category, INGREDIENT_CATEGORIES)),
    check('ingredients_grams_per_ml_check', sql`${t.gramsPerMl} IS NULL OR ${t.gramsPerMl} > 0`),
    check(
      'ingredients_grams_per_each_check',
      sql`${t.gramsPerEach} IS NULL OR ${t.gramsPerEach} > 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Recipes (DESIGN §4.3)
// ---------------------------------------------------------------------------

export const recipes = sqliteTable(
  'recipes',
  {
    id: id(),
    name: text('name').notNull(),
    servings: integer('servings').notNull(),
    prepMinutes: integer('prep_minutes'),
    cookMinutes: integer('cook_minutes'),
    /** Markdown. */
    instructions: text('instructions').notNull().default(''),
    sourceUrl: text('source_url'),
    notes: text('notes'),
    rating: integer('rating'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: text('archived_at'),
  },
  (t) => [
    index('recipes_name_idx').on(t.name),
    check('recipes_servings_check', sql`${t.servings} > 0`),
    check('recipes_rating_check', sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 5`),
  ],
);

export const recipeIngredients = sqliteTable(
  'recipe_ingredients',
  {
    id: id(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    /** Null for "to taste". */
    quantity: real('quantity'),
    unit: text('unit', { enum: UNIT_KEYS }),
    preparation: text('preparation'),
    isOptional: integer('is_optional', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull(),
  },
  (t) => [
    index('recipe_ingredients_recipe_idx').on(t.recipeId, t.sortOrder),
    index('recipe_ingredients_ingredient_idx').on(t.ingredientId),
    check('recipe_ingredients_unit_check', sql`${t.unit} IS NULL OR ${oneOf(t.unit, UNIT_KEYS)}`),
    check(
      'recipe_ingredients_quantity_check',
      sql`(${t.quantity} IS NULL AND ${t.unit} IS NULL) OR (${t.quantity} > 0 AND ${t.unit} IS NOT NULL)`,
    ),
  ],
);

export const tags = sqliteTable(
  'tags',
  {
    id: id(),
    name: text('name').notNull(),
  },
  (t) => [uniqueIndex('tags_name_unique').on(sql`lower(${t.name})`)],
);

export const recipeTags = sqliteTable(
  'recipe_tags',
  {
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.tagId] }), index('recipe_tags_tag_idx').on(t.tagId)],
);

// ---------------------------------------------------------------------------
// Meal plan (DESIGN §4.4). Entries are keyed by calendar date, not by a
// week row, so changing the week's start day just regroups them.
// ---------------------------------------------------------------------------

export const mealPlanEntries = sqliteTable(
  'meal_plan_entries',
  {
    id: id(),
    /** YYYY-MM-DD. */
    date: text('date').notNull(),
    slot: text('slot', { enum: MEAL_SLOTS }).notNull(),
    /** Null for a free-text entry ("leftovers", "eating out"). Recipes are never hard-deleted. */
    recipeId: text('recipe_id').references(() => recipes.id, { onDelete: 'restrict' }),
    /** Required when recipeId is null. */
    label: text('label'),
    /** Null means the household size setting. */
    servings: integer('servings'),
    /** Order within the date and slot. */
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('meal_plan_entries_date_idx').on(t.date, t.slot, t.sortOrder),
    index('meal_plan_entries_recipe_idx').on(t.recipeId),
    check('meal_plan_entries_slot_check', oneOf(t.slot, MEAL_SLOTS)),
    check(
      'meal_plan_entries_date_check',
      sql`${t.date} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
    ),
    check(
      'meal_plan_entries_target_check',
      sql`${t.recipeId} IS NOT NULL OR (${t.label} IS NOT NULL AND ${t.label} <> '')`,
    ),
    check(
      'meal_plan_entries_servings_check',
      sql`${t.servings} IS NULL OR ${t.servings} BETWEEN 1 AND 100`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Settings (DESIGN §4.7): a single row with id = 1.
// ---------------------------------------------------------------------------

export const settings = sqliteTable(
  'settings',
  {
    id: integer('id').primaryKey().default(1),
    householdSize: integer('household_size').notNull().default(2),
    /** 0 = Sunday … 6 = Saturday. */
    weekStartsOn: integer('week_starts_on').notNull().default(0),
  },
  (t) => [
    check('settings_single_row', sql`${t.id} = 1`),
    check('settings_household_size_check', sql`${t.householdSize} > 0`),
    check('settings_week_starts_on_check', sql`${t.weekStartsOn} BETWEEN 0 AND 6`),
  ],
);

// ---------------------------------------------------------------------------
// Shopping list state (DESIGN §4.6). The list itself is derived from the plan;
// these are the household's decisions about it, keyed by the week's start date.
// ---------------------------------------------------------------------------

/** "Bought it" or "already have it" for one ingredient in one week. No row means neither. */
export const shoppingMarks = sqliteTable(
  'shopping_marks',
  {
    weekStart: text('week_start').notNull(),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    mark: text('mark', { enum: SHOPPING_MARKS }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.weekStart, t.ingredientId] }),
    check('shopping_marks_mark_check', oneOf(t.mark, SHOPPING_MARKS)),
  ],
);

/** Things to buy that aren't in a recipe (paper towels). */
export const shoppingExtras = sqliteTable(
  'shopping_extras',
  {
    id: id(),
    weekStart: text('week_start').notNull(),
    text: text('text').notNull(),
    category: text('category', { enum: INGREDIENT_CATEGORIES }).notNull().default('other'),
    boughtAt: text('bought_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('shopping_extras_week_idx').on(t.weekStart, t.createdAt),
    check('shopping_extras_category_check', oneOf(t.category, INGREDIENT_CATEGORIES)),
    check('shopping_extras_text_check', sql`length(trim(${t.text})) > 0`),
  ],
);

/**
 * Whether each exported reminder was ticked when last checked (DESIGN §4.9), so
 * a sync applies only what changed since then. No row counts as not ticked.
 */
export const remindersSeen = sqliteTable(
  'reminders_seen',
  {
    weekStart: text('week_start').notNull(),
    /** Lowercased, because reminders are matched to items by title. */
    title: text('title').notNull(),
    completed: integer('completed', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.weekStart, t.title] }),
    check('reminders_seen_completed_check', sql`${t.completed} IN (0, 1)`),
  ],
);
