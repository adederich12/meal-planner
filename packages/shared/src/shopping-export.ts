import { INGREDIENT_CATEGORIES } from './enums.js';
import type { ShoppingItem, ShoppingList } from './shopping.js';

/**
 * The shopping list as it leaves the app (DESIGN §4.9): Apple Reminders on the
 * API side, copied text on the web side. Same rules as print: only what's left
 * to buy, so no staples and nothing bought or already at home.
 */

export interface ShoppingExportLine {
  title: string;
  /** The amount ("2 1/2 cups"), or null when there is none. */
  note: string | null;
}

/** "2 cups + 300 g", "2 cups + to taste", or "as needed" with no measured amount. */
export function itemAmountText(item: Pick<ShoppingItem, 'amounts' | 'unmeasured'>): string {
  const measured = item.amounts.map((a) => a.text).join(' + ');
  if (!item.unmeasured) return measured;
  return measured ? `${measured} + to taste` : 'as needed';
}

/**
 * One line per thing to buy, in store-section order. Titles are unique ignoring case, because
 * exporting again matches reminders by title.
 */
export function shoppingExportLines(
  list: Pick<ShoppingList, 'items' | 'extras'>,
): ShoppingExportLine[] {
  const lines = INGREDIENT_CATEGORIES.flatMap((category) => [
    ...list.items
      .filter((i) => i.category === category && !i.isStaple && i.mark === null)
      .map((i) => ({ title: i.name, note: itemAmountText(i) || null })),
    ...list.extras
      .filter((e) => e.category === category && !e.bought)
      .map((e) => ({ title: e.text, note: null })),
  ]);
  const byTitle = new Map<string, ShoppingExportLine>();
  for (const line of lines) {
    const key = line.title.toLowerCase();
    // "Onion" typed by hand as well as planned: keep the one that has an amount.
    if (!byTitle.get(key)?.note) byTitle.set(key, line);
  }
  return [...byTitle.values()];
}

/** One item per line: "onion (3)". */
export function shoppingExportText(lines: readonly ShoppingExportLine[]): string {
  return lines.map((l) => (l.note ? `${l.title} (${l.note})` : l.title)).join('\n');
}
