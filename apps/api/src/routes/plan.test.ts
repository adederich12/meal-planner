import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlanEntryInput } from '@meal-planner/shared';
import { buildApp, type App } from '../app.js';
import { createTestDeps, testConfig } from '../test/helpers.js';

// A Sunday-start week: Sun 2026-11-01 … Sat 2026-11-07.
const WEEK = '2026-11-01';

describe('settings routes', () => {
  let app: App;
  let cleanup: () => void;

  beforeEach(async () => {
    const deps = createTestDeps();
    cleanup = deps.cleanup;
    app = await buildApp(testConfig, deps);
  });
  afterEach(async () => {
    await app.close();
    cleanup();
  });

  it('returns defaults until saved, then the saved values', async () => {
    expect((await app.inject({ url: '/api/settings' })).json()).toEqual({
      householdSize: 2,
      weekStartsOn: 0,
    });
    const put = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { householdSize: 4, weekStartsOn: 1 },
    });
    expect(put.json()).toEqual({ householdSize: 4, weekStartsOn: 1 });
    // Saving twice updates the single row rather than adding another.
    await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { householdSize: 3, weekStartsOn: 1 },
    });
    expect((await app.inject({ url: '/api/settings' })).json().householdSize).toBe(3);
  });

  it('validates ranges', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { householdSize: 0, weekStartsOn: 7 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('planner routes', () => {
  let app: App;
  let cleanup: () => void;
  let tacos: string;
  let soup: string;

  beforeEach(async () => {
    const deps = createTestDeps();
    cleanup = deps.cleanup;
    app = await buildApp(testConfig, deps);
    const add = async (name: string, servings: number) =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/recipes',
          payload: { name, servings },
        })
      ).json().id as string;
    tacos = await add('Tacos', 4);
    soup = await add('Soup', 6);
  });
  afterEach(async () => {
    await app.close();
    cleanup();
  });

  const plan = (body: PlanEntryInput) =>
    app.inject({ method: 'POST', url: '/api/plan/entries', payload: body });
  const week = async (start = WEEK) =>
    (await app.inject({ url: `/api/plan/weeks/${start}` })).json();

  it('returns the seven dates and the week’s entries in day and slot order', async () => {
    await plan({ date: '2026-11-03', slot: 'dinner', recipeId: soup });
    await plan({ date: '2026-11-03', slot: 'breakfast', label: 'Oatmeal' });
    await plan({ date: '2026-11-01', slot: 'dinner', recipeId: tacos, servings: 6 });
    // Outside the week: not included.
    await plan({ date: '2026-11-08', slot: 'dinner', recipeId: tacos });

    const res = await week();
    expect(res.dates).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
    ]);
    expect(res.entries.map((e: { date: string; slot: string }) => `${e.date} ${e.slot}`)).toEqual([
      '2026-11-01 dinner',
      '2026-11-03 breakfast',
      '2026-11-03 dinner',
    ]);
    expect(res.entries[0]).toMatchObject({
      recipe: { id: tacos, name: 'Tacos', servings: 4, archivedAt: null },
      servings: 6,
      label: null,
    });
    expect(res.entries[1]).toMatchObject({ recipe: null, label: 'Oatmeal', servings: null });
  });

  it('requires a recipe or a note', async () => {
    const res = await plan({ date: WEEK, slot: 'lunch', label: '  ' });
    expect(res.statusCode).toBe(400);
  });

  it('rejects unknown and archived recipes', async () => {
    expect(
      (await plan({ date: WEEK, slot: 'dinner', recipeId: crypto.randomUUID() })).json().error.code,
    ).toBe('UNKNOWN_RECIPE');
    await app.inject({ method: 'POST', url: `/api/recipes/${soup}/archive` });
    expect((await plan({ date: WEEK, slot: 'dinner', recipeId: soup })).json().error.code).toBe(
      'RECIPE_ARCHIVED',
    );
  });

  it('keeps an archived recipe on an existing entry, and shows it as archived', async () => {
    const { id } = (await plan({ date: WEEK, slot: 'dinner', recipeId: soup })).json();
    await app.inject({ method: 'POST', url: `/api/recipes/${soup}/archive` });
    const edit = await app.inject({
      method: 'PUT',
      url: `/api/plan/entries/${id}`,
      payload: { date: WEEK, slot: 'dinner', recipeId: soup, servings: 2 },
    });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().recipe.archivedAt).toEqual(expect.any(String));
  });

  it('appends within a slot and moves an entry to the end of its new slot', async () => {
    const a = (await plan({ date: WEEK, slot: 'dinner', recipeId: tacos })).json();
    const b = (await plan({ date: WEEK, slot: 'dinner', label: 'Salad' })).json();
    expect([a.sortOrder, b.sortOrder]).toEqual([0, 1]);

    const c = (await plan({ date: '2026-11-02', slot: 'lunch', label: 'Leftovers' })).json();
    const moved = await app.inject({
      method: 'PUT',
      url: `/api/plan/entries/${c.id}`,
      payload: { date: WEEK, slot: 'dinner', label: 'Leftovers' },
    });
    expect(moved.json()).toMatchObject({ date: WEEK, slot: 'dinner', sortOrder: 2 });
  });

  it('removes an entry', async () => {
    const { id } = (await plan({ date: WEEK, slot: 'dinner', recipeId: tacos })).json();
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/plan/entries/${id}` })).statusCode,
    ).toBe(204);
    expect((await week()).entries).toEqual([]);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/plan/entries/${id}` })).statusCode,
    ).toBe(404);
  });

  it('copies last week into this week, skipping archived recipes', async () => {
    await plan({ date: '2026-10-25', slot: 'dinner', recipeId: tacos, servings: 8 });
    await plan({ date: '2026-10-27', slot: 'lunch', label: 'Leftovers' });
    await plan({ date: '2026-10-28', slot: 'dinner', recipeId: soup });
    await app.inject({ method: 'POST', url: `/api/recipes/${soup}/archive` });
    // Already planned this week: kept, and copies go after it.
    await plan({ date: '2026-11-01', slot: 'dinner', label: 'Pizza night' });

    const res = await app.inject({ method: 'POST', url: `/api/plan/weeks/${WEEK}/copy-previous` });
    expect(res.json()).toEqual({ copied: 2, skipped: 1 });

    const entries = (await week()).entries;
    expect(
      entries.map(
        (e: { date: string; label: string | null; recipe: { name: string } | null }) =>
          `${e.date} ${e.recipe?.name ?? e.label}`,
      ),
    ).toEqual(['2026-11-01 Pizza night', '2026-11-01 Tacos', '2026-11-03 Leftovers']);
    expect(entries[1].servings).toBe(8);
  });

  it('rejects a malformed week start', async () => {
    expect((await app.inject({ url: '/api/plan/weeks/next-week' })).statusCode).toBe(400);
  });
});
