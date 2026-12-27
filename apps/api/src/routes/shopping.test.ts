import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ShoppingList } from '@meal-planner/shared';
import { buildApp, type App } from '../app.js';
import { createTestDeps, testConfig } from '../test/helpers.js';

// Sun 2026-11-01 … Sat 2026-11-07 (default settings: Sunday start, household of 2).
const WEEK = '2026-11-01';

describe('shopping routes', () => {
  let app: App;
  let cleanup: () => void;
  let onion: string;
  let tortilla: string;
  let salt: string;
  let tacos: string;

  const post = async (url: string, payload: object) => {
    const res = await app.inject({ method: 'POST', url, payload });
    expect(res.statusCode, res.body).toBe(201);
    return res.json();
  };
  const list = async (week = WEEK) =>
    (await app.inject({ url: `/api/shopping/weeks/${week}` })).json() as ShoppingList;
  const item = (l: ShoppingList, id: string) => l.items.find((i) => i.ingredientId === id);

  beforeEach(async () => {
    const deps = createTestDeps();
    cleanup = deps.cleanup;
    app = await buildApp(testConfig, deps);
    onion = (await post('/api/ingredients', { name: 'onion', category: 'produce' })).id;
    tortilla = (
      await post('/api/ingredients', {
        name: 'tortilla',
        category: 'bakery',
        countNoun: 'tortilla',
      })
    ).id;
    salt = (await post('/api/ingredients', { name: 'salt', category: 'spices', isStaple: true }))
      .id;
    tacos = (
      await post('/api/recipes', {
        name: 'Tacos',
        servings: 4,
        ingredients: [
          { ingredientId: tortilla, quantity: 8, unit: 'each' },
          { ingredientId: onion, quantity: 1, unit: 'each' },
          { ingredientId: salt, quantity: null, unit: null },
          { ingredientId: onion, quantity: 1, unit: 'each', isOptional: true },
        ],
      })
    ).id;
  });
  afterEach(async () => {
    await app.close();
    cleanup();
  });

  it('is empty for a week with nothing planned', async () => {
    expect(await list()).toMatchObject({ weekStart: WEEK, items: [], extras: [], recipeMeals: 0 });
  });

  it('combines the week’s meals, scaled to their servings', async () => {
    // Household size (2) for one, 8 servings for the other: 0.5× + 2× the recipe.
    await post('/api/plan/entries', { date: '2026-11-03', slot: 'dinner', recipeId: tacos });
    await post('/api/plan/entries', {
      date: '2026-11-06',
      slot: 'dinner',
      recipeId: tacos,
      servings: 8,
    });
    await post('/api/plan/entries', { date: '2026-11-04', slot: 'dinner', label: 'Leftovers' });
    // Outside the week: ignored.
    await post('/api/plan/entries', { date: '2026-11-08', slot: 'dinner', recipeId: tacos });

    const l = await list();
    expect(l.recipeMeals).toBe(2);
    expect(item(l, tortilla)).toMatchObject({
      amounts: [{ quantity: 20, unit: 'each', text: '20 tortillas' }],
      sources: [
        { date: '2026-11-03', recipeName: 'Tacos', amountText: '4 tortillas' },
        { date: '2026-11-06', recipeName: 'Tacos', amountText: '16 tortillas' },
      ],
    });
    // 2 1/2 onions rounds up to 3 to buy; the optional extra onion is left out.
    expect(item(l, onion)?.amounts[0]?.text).toBe('3');
    expect(item(l, salt)).toMatchObject({ isStaple: true, unmeasured: true, amounts: [] });
  });

  it('stores marks per week, and clears them', async () => {
    await post('/api/plan/entries', { date: '2026-11-03', slot: 'dinner', recipeId: tacos });
    await post('/api/plan/entries', { date: '2026-11-10', slot: 'dinner', recipeId: tacos });
    const mark = (week: string, id: string, m: string | null) =>
      app.inject({
        method: 'PUT',
        url: `/api/shopping/weeks/${week}/marks/${id}`,
        payload: { mark: m },
      });

    expect((await mark(WEEK, onion, 'bought')).statusCode).toBe(204);
    await mark(WEEK, tortilla, 'have');
    await mark(WEEK, tortilla, 'bought'); // changing a mark replaces it
    let l = await list();
    expect(item(l, onion)?.mark).toBe('bought');
    expect(item(l, tortilla)?.mark).toBe('bought');
    // Next week is untouched.
    expect(item(await list('2026-11-08'), onion)?.mark).toBeNull();

    await mark(WEEK, onion, null);
    l = await list();
    expect(item(l, onion)?.mark).toBeNull();

    const missing = await mark(WEEK, '00000000-0000-4000-8000-000000000000', 'have');
    expect(missing.statusCode).toBe(404);
    expect((await mark(WEEK, onion, 'gone')).statusCode).toBe(400);
  });

  it('adds, edits, ticks, and removes extras', async () => {
    const extra = await post(`/api/shopping/weeks/${WEEK}/extras`, { text: '  Paper towels ' });
    expect(extra).toMatchObject({ text: 'Paper towels', category: 'other', bought: false });

    const put = await app.inject({
      method: 'PUT',
      url: `/api/shopping/extras/${extra.id}`,
      payload: { text: 'Paper towels', category: 'other', bought: true },
    });
    expect(put.json().bought).toBe(true);
    expect((await list()).extras).toEqual([put.json()]);
    expect((await list('2026-11-08')).extras).toEqual([]);

    const empty = await post(`/api/shopping/weeks/${WEEK}/extras`, { text: 'x' });
    const bad = await app.inject({
      method: 'PUT',
      url: `/api/shopping/extras/${empty.id}`,
      payload: { text: '   ' },
    });
    expect(bad.statusCode).toBe(400);

    const del = () => app.inject({ method: 'DELETE', url: `/api/shopping/extras/${extra.id}` });
    expect((await del()).statusCode).toBe(204);
    expect((await del()).statusCode).toBe(404);
  });

  describe('export to Reminders', () => {
    const url = `/api/shopping/weeks/${WEEK}/reminders`;

    it('sends what is left to buy to the week’s list', async () => {
      const calls: unknown[] = [];
      await app.close();
      cleanup();
      const deps = createTestDeps();
      cleanup = deps.cleanup;
      app = await buildApp(testConfig, {
        ...deps,
        reminders: async (listName, lines) => {
          calls.push({ listName, lines });
          return { added: lines.length, updated: 0 };
        },
      });
      expect((await app.inject({ url: '/api/health' })).json().features.reminders).toBe(true);

      const empty = await app.inject({ method: 'POST', url, payload: {} });
      expect(empty.statusCode).toBe(400);
      expect(empty.json().error.code).toBe('NOTHING_TO_BUY');

      await post(`/api/shopping/weeks/${WEEK}/extras`, { text: 'paper towels' });
      const res = await app.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({ listName: 'Shopping Nov 1 – Nov 7', added: 1, updated: 0 });
      expect(calls).toEqual([
        { listName: 'Shopping Nov 1 – Nov 7', lines: [{ title: 'paper towels', note: null }] },
      ]);

      // What another website could send without a CORS preflight.
      for (const headers of [{}, { 'content-type': 'text/plain' }]) {
        const crossSite = await app.inject({ method: 'POST', url, headers, payload: '' });
        expect(crossSite.statusCode).toBeGreaterThanOrEqual(400);
      }
      expect(calls).toHaveLength(1);
    });

    it('is refused when the server is not a Mac', async () => {
      const res = await app.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('REMINDERS_UNAVAILABLE');
    });
  });
});
