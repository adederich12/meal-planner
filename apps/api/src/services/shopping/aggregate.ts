/**
 * Turns the week's planned recipe lines into shopping list items (DESIGN §4.5).
 * Pure: the service fetches rows, this does the unit math (through units.ts).
 */
import {
  combineAmounts,
  formatAmount,
  INGREDIENT_CATEGORIES,
  MEAL_SLOTS,
  scaleAmount,
  toDisplayAmount,
  toShoppingAmount,
  type Amount,
  type IngredientCategory,
  type MealSlot,
  type ShoppingItem,
  type ShoppingSource,
  type Unit,
} from '@meal-planner/shared';

export interface PlannedLine {
  entryId: string;
  date: string;
  slot: MealSlot;
  recipeId: string;
  recipeName: string;
  /** Planned servings ÷ the servings the recipe is written for. */
  factor: number;
  quantity: number | null;
  unit: Unit | null;
  isOptional: boolean;
  ingredient: {
    id: string;
    name: string;
    category: IngredientCategory;
    countNoun: string | null;
    gramsPerMl: number | null;
    gramsPerEach: number | null;
    isStaple: boolean;
  };
}

export type ListItem = Omit<ShoppingItem, 'mark'>;

/**
 * Groups lines by ingredient, scales each by its meal's servings, and totals
 * them, merging units where the ingredient's conversion data allows. Counted
 * items round up to whole ones; each meal's own amount (in sources) stays exact.
 * Optional lines are left out. Staples are kept and flagged; the page decides
 * how to show them.
 */
export function aggregateLines(lines: PlannedLine[]): ListItem[] {
  const groups = new Map<string, PlannedLine[]>();
  for (const line of lines) {
    if (line.isOptional) continue;
    const group = groups.get(line.ingredient.id);
    if (group) group.push(line);
    else groups.set(line.ingredient.id, [line]);
  }

  const items = [...groups.values()].map((group): ListItem => {
    const { ingredient } = group[0]!;
    const scaled: Amount[] = [];
    const sources: ShoppingSource[] = [];
    let unmeasured = false;

    for (const line of group) {
      const amount =
        line.quantity !== null && line.unit !== null
          ? scaleAmount({ quantity: line.quantity, unit: line.unit }, line.factor)
          : null;
      if (amount) scaled.push(amount);
      else unmeasured = true;
      sources.push({
        entryId: line.entryId,
        date: line.date,
        slot: line.slot,
        recipeId: line.recipeId,
        recipeName: line.recipeName,
        amountText: amount ? formatAmount(amount, ingredient.countNoun) : null,
      });
    }

    const amounts = combineAmounts(scaled, ingredient).map((base) => {
      const shown = toShoppingAmount(toDisplayAmount(base));
      return { ...shown, text: formatAmount(shown, ingredient.countNoun) };
    });

    sources.sort((a, b) =>
      a.date === b.date
        ? MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot)
        : a.date.localeCompare(b.date),
    );

    return {
      ingredientId: ingredient.id,
      name: ingredient.name,
      category: ingredient.category,
      isStaple: ingredient.isStaple,
      amounts,
      unmeasured,
      sources,
    };
  });

  // Store walk-through order, then alphabetical within a section.
  return items.sort(
    (a, b) =>
      INGREDIENT_CATEGORIES.indexOf(a.category) - INGREDIENT_CATEGORIES.indexOf(b.category) ||
      a.name.localeCompare(b.name),
  );
}
