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

  describe('Apple Reminders', () => {
    const url = `/api/shopping/weeks/${WEEK}/reminders`;
    const LIST = 'Shopping Nov 1 – Nov 7';
    /** Stands in for the Reminders app: list name → title → ticked. */
    let lists: Map<string, Map<string, boolean>>;
    let calls: string[];

    const send = async (path = '') => {
      const res = await app.inject({ method: 'POST', url: url + path, payload: {} });
      expect(res.statusCode, res.body).toBe(200);
      return res.json();
    };
    const extra = (text: string) => post(`/api/shopping/weeks/${WEEK}/extras`, { text });
    const bought = async () =>
      (await list()).extras
        .filter((e) => e.bought)
        .map((e) => e.text)
        .sort();
    const tick = (title: string, completed = true) => lists.get(LIST)!.set(title, completed);

    /** The outer app has no Reminders, like a server that isn't a Mac. */
    const useMac = async () => {
      await app.close();
      cleanup();
      const deps = createTestDeps();
      cleanup = deps.cleanup;
      lists = new Map();
      calls = [];
      app = await buildApp(testConfig, {
        ...deps,
        reminders: {
          read: async (name) => {
            calls.push('read');
            return [...(lists.get(name) ?? [])].map(([title, completed]) => ({ title, completed }));
          },
          add: async (name, lines) => {
            calls.push('add');
            const rows = lists.get(name) ?? new Map<string, boolean>();
            lists.set(name, rows);
            const added = lines.filter((l) => !rows.has(l.title)).length;
            const updated = lines.filter((l) => rows.get(l.title)).length;
            for (const l of lines) rows.set(l.title, false);
            return { added, updated };
          },
        },
      });
    };

    it('sends what is left to buy to the week’s list', async () => {
      await useMac();
      expect((await app.inject({ url: '/api/health' })).json().features.reminders).toBe(true);

      const empty = await app.inject({ method: 'POST', url, payload: {} });
      expect(empty.statusCode).toBe(400);
      expect(empty.json().error.code).toBe('NOTHING_TO_BUY');

      await extra('paper towels');
      expect(await send()).toEqual({ listName: LIST, added: 1, updated: 0 });
      expect([...lists.get(LIST)!.keys()]).toEqual(['paper towels']);
    });

    it('refuses what another website could send without a CORS preflight', async () => {
      await useMac();
      await extra('soap');
      for (const path of ['', '/sync']) {
        for (const headers of [{}, { 'content-type': 'text/plain' }]) {
          const res = await app.inject({ method: 'POST', url: url + path, headers, payload: '' });
          expect(res.statusCode).toBeGreaterThanOrEqual(400);
        }
      }
      expect(calls).toEqual([]);
    });

    it('brings ticks back, for ingredients and extras, and un-ticks too', async () => {
      await useMac();
      const lime = (await post('/api/ingredients', { name: 'lime', category: 'produce' })).id;
      const recipe = await post('/api/recipes', {
        name: 'Limeade',
        servings: 2,
        ingredients: [{ ingredientId: lime, quantity: 2, unit: 'each' }],
      });
      await post('/api/plan/entries', { date: WEEK, slot: 'dinner', recipeId: recipe.id });
      await extra('Soap');
      await extra('milk');
      await send();

      tick('lime');
      tick('Soap');
      expect(await send('/sync')).toEqual({ bought: 2, reopened: 0 });
      expect(item(await list(), lime)!.mark).toBe('bought');
      expect(await bought()).toEqual(['Soap']);
      expect(await send('/sync')).toEqual({ bought: 0, reopened: 0 });

      tick('lime', false);
      expect(await send('/sync')).toEqual({ bought: 0, reopened: 1 });
      expect(item(await list(), lime)!.mark).toBeNull();
    });

    it('keeps a correction made in the app, and export un-ticks the reminder', async () => {
      await useMac();
      const soap = await extra('soap');
      await send();
      tick('soap');
      await send('/sync');

      await app.inject({
        method: 'PUT',
        url: `/api/shopping/extras/${soap.id}`,
        payload: { text: 'soap', bought: false },
      });
      await send('/sync');
      expect(await bought()).toEqual([]);

      expect(await send()).toEqual({ listName: LIST, added: 0, updated: 1 });
      expect(lists.get(LIST)!.get('soap')).toBe(false);
      await send('/sync');
      expect(await bought()).toEqual([]);
    });

    it('picks up ticks before exporting, so nothing just bought is sent back', async () => {
      await useMac();
      await extra('soap');
      await extra('milk');
      await send();
      tick('soap');
      await extra('eggs');
      expect(await send()).toEqual({ listName: LIST, added: 1, updated: 0 });
      expect(lists.get(LIST)!.get('soap')).toBe(true);
      expect(await bought()).toEqual(['soap']);
    });

    it('starts over if the Reminders list was deleted', async () => {
      await useMac();
      await extra('soap');
      await extra('milk');
      await send();
      tick('soap');
      await send('/sync');
      lists.clear();
      expect(await send('/sync')).toEqual({ bought: 0, reopened: 0 });
      await send();
      expect([...lists.get(LIST)!.keys()]).toEqual(['milk']);
      await send('/sync');
      expect(await bought()).toEqual(['soap']);
    });

    it('does not open Reminders for a week that was never exported', async () => {
      await useMac();
      await extra('soap');
      expect(await send('/sync')).toEqual({ bought: 0, reopened: 0 });
      expect(calls).toEqual([]);
    });

    it('is refused when the server is not a Mac', async () => {
      for (const path of ['', '/sync']) {
        const res = await app.inject({ method: 'POST', url: url + path, payload: {} });
        expect(res.statusCode).toBe(400);
        expect(res.json().error.code).toBe('REMINDERS_UNAVAILABLE');
      }
    });
  });
});
