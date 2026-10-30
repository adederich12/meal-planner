import { describe, expect, it } from 'vitest';
import { aggregateLines, type PlannedLine } from './aggregate.js';

const onion = {
  id: 'onion',
  name: 'yellow onion',
  category: 'produce' as const,
  countNoun: null,
  gramsPerMl: 0.68,
  gramsPerEach: 150,
  isStaple: false,
};
const garlic = { ...onion, id: 'garlic', name: 'garlic', countNoun: 'clove', gramsPerEach: 5 };
const rice = {
  ...onion,
  id: 'rice',
  name: 'rice',
  category: 'pantry' as const,
  gramsPerEach: null,
};
const salt = { ...rice, id: 'salt', name: 'salt', category: 'spices' as const, isStaple: true };
const beef = {
  ...rice,
  id: 'beef',
  name: 'ground beef',
  category: 'meat' as const,
  gramsPerMl: null,
};

let n = 0;
function line(
  ingredient: PlannedLine['ingredient'],
  quantity: number | null,
  unit: PlannedLine['unit'],
  extra: Partial<PlannedLine> = {},
): PlannedLine {
  n++;
  return {
    entryId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    date: '2026-11-03',
    slot: 'dinner',
    recipeId: '00000000-0000-4000-8000-000000000999',
    recipeName: 'Tacos',
    factor: 1,
    quantity,
    unit,
    isOptional: false,
    ingredient,
    ...extra,
  };
}

const byId = (items: ReturnType<typeof aggregateLines>, id: string) =>
  items.find((i) => i.ingredientId === id)!;

describe('aggregateLines', () => {
  it('scales each meal by planned ÷ written servings, then totals', () => {
    const items = aggregateLines([
      line(rice, 1, 'cup', { factor: 2 }), // a 2-serving recipe planned for 4
      line(rice, 1, 'cup', { factor: 0.5 }),
    ]);
    expect(byId(items, 'rice').amounts.map((a) => a.text)).toEqual(['2 1/2 cups']);
  });

  it('merges count and volume into items when the ingredient has the data', () => {
    // 1 cup chopped onion ≈ 161 g ≈ 1.07 onions; plus 2 onions.
    const items = aggregateLines([line(onion, 2, 'each'), line(onion, 1, 'cup')]);
    expect(byId(items, 'onion').amounts).toHaveLength(1);
    expect(byId(items, 'onion').amounts[0]).toMatchObject({ unit: 'each', text: '3' });
  });

  it('keeps separate totals when amounts can’t be converted', () => {
    const items = aggregateLines([line(beef, 1, 'lb'), line(beef, 2, 'cup')]);
    expect(byId(items, 'beef').amounts.map((a) => a.text)).toEqual(['1 lb', '2 cups']);
  });

  it('uses the count noun and picks a readable unit', () => {
    const items = aggregateLines([line(garlic, 3, 'each'), line(garlic, 2, 'each')]);
    expect(byId(items, 'garlic').amounts[0]!.text).toBe('5 cloves');
    const small = aggregateLines([line(rice, 2, 'tsp'), line(rice, 2, 'tsp')]);
    expect(byId(small, 'rice').amounts[0]!.text).toBe('1 1/3 tbsp');
  });

  it('flags unmeasured use, keeps staples, drops optional lines', () => {
    const items = aggregateLines([
      line(salt, null, null),
      line(rice, 1, 'cup', { isOptional: true }),
    ]);
    expect(items.map((i) => i.ingredientId)).toEqual(['salt']);
    expect(items[0]).toMatchObject({ isStaple: true, unmeasured: true, amounts: [] });
  });

  it('lists where each amount came from, in day and meal order', () => {
    const items = aggregateLines([
      line(rice, 1, 'cup', { date: '2026-11-05', recipeName: 'Curry' }),
      line(rice, 2, 'cup', { date: '2026-11-03', slot: 'dinner', recipeName: 'Burrito bowl' }),
      line(rice, 1, 'cup', { date: '2026-11-03', slot: 'lunch', recipeName: 'Fried rice' }),
    ]);
    expect(byId(items, 'rice').sources.map((s) => `${s.recipeName}: ${s.amountText}`)).toEqual([
      'Fried rice: 1 cup',
      'Burrito bowl: 2 cups',
      'Curry: 1 cup',
    ]);
  });

  it('sorts by store section, then name', () => {
    const items = aggregateLines([
      line(salt, null, null),
      line(rice, 1, 'cup'),
      line(onion, 1, 'each'),
      line(garlic, 1, 'each'),
      line(beef, 1, 'lb'),
    ]);
    expect(items.map((i) => i.name)).toEqual([
      'garlic',
      'yellow onion',
      'ground beef',
      'rice',
      'salt',
    ]);
  });
});
