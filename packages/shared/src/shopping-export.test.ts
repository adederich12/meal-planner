import { describe, expect, it } from 'vitest';
import type { ShoppingExtra, ShoppingItem } from './shopping.js';
import { itemAmountText, shoppingExportLines, shoppingExportText } from './shopping-export.js';

const item = (name: string, over: Partial<ShoppingItem> = {}): ShoppingItem => ({
  ingredientId: name,
  name,
  category: 'produce',
  isStaple: false,
  amounts: [{ quantity: 3, unit: 'each', text: '3' }],
  unmeasured: false,
  sources: [],
  mark: null,
  ...over,
});
const extra = (text: string, over: Partial<ShoppingExtra> = {}): ShoppingExtra => ({
  id: text,
  text,
  category: 'other',
  bought: false,
  ...over,
});

describe('shoppingExportLines', () => {
  it('keeps only what is left to buy', () => {
    const lines = shoppingExportLines({
      items: [
        item('onion'),
        item('lime', { mark: 'bought' }),
        item('rice', { mark: 'have' }),
        item('salt', { isStaple: true }),
      ],
      extras: [extra('paper towels'), extra('soap', { bought: true })],
    });
    expect(lines).toEqual([
      { title: 'onion', note: '3' },
      { title: 'paper towels', note: null },
    ]);
  });

  it('puts extras with their store section', () => {
    const lines = shoppingExportLines({
      items: [item('onion'), item('milk', { category: 'dairy' })],
      extras: [extra('bananas', { category: 'produce' })],
    });
    expect(lines.map((l) => l.title)).toEqual(['onion', 'bananas', 'milk']);
  });

  it('merges repeated titles, keeping the amount whichever comes first', () => {
    const planned = item('onion', { category: 'pantry' });
    for (const category of ['produce', 'other'] as const) {
      const lines = shoppingExportLines({
        items: [planned],
        extras: [extra('Onion', { category })],
      });
      expect(lines).toEqual([{ title: 'onion', note: '3' }]);
    }
  });
});

it('shoppingExportText writes one item per line', () => {
  const text = shoppingExportText([
    { title: 'onion', note: '3' },
    { title: 'paper towels', note: null },
  ]);
  expect(text).toBe('onion (3)\npaper towels');
});

it('itemAmountText covers measured, mixed, and unmeasured', () => {
  const { amounts } = item('onion');
  expect(itemAmountText({ amounts, unmeasured: false })).toBe('3');
  expect(itemAmountText({ amounts, unmeasured: true })).toBe('3 + to taste');
  expect(itemAmountText({ amounts: [], unmeasured: true })).toBe('as needed');
});
