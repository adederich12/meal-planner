import { describe, expect, it } from 'vitest';
import type { PlanEntry } from '@meal-planner/shared';
import { dayLabel, rangeLabel, todayLocal } from '../lib/calendar';
import { PlanEntryFormSchema, toPlanEntryFormValues } from './plan-entry-form';
import { SettingsFormSchema, toSettingsFormValues } from './settings-form';

const RECIPE = '00000000-0000-4000-8000-000000000001';
const base = toPlanEntryFormValues(undefined, { date: '2026-11-03', slot: 'dinner' });

describe('PlanEntryFormSchema', () => {
  it('turns a recipe entry into API input; blank servings means household size', () => {
    expect(PlanEntryFormSchema.parse({ ...base, recipeId: RECIPE })).toEqual({
      date: '2026-11-03',
      slot: 'dinner',
      recipeId: RECIPE,
      label: null,
      servings: null,
    });
    expect(PlanEntryFormSchema.parse({ ...base, recipeId: RECIPE, servings: '6' }).servings).toBe(
      6,
    );
  });

  it('a note drops any recipe and servings left over from the other tab', () => {
    expect(
      PlanEntryFormSchema.parse({
        ...base,
        mode: 'note',
        recipeId: RECIPE,
        servings: '6',
        label: ' Leftovers ',
      }),
    ).toMatchObject({ recipeId: null, servings: null, label: 'Leftovers' });
  });

  it('puts errors on the right field', () => {
    const paths = (v: typeof base) =>
      PlanEntryFormSchema.safeParse(v).error?.issues.map((i) => i.path.join('.'));
    expect(paths(base)).toEqual(['recipeId']);
    expect(paths({ ...base, mode: 'note' })).toEqual(['label']);
    expect(paths({ ...base, recipeId: RECIPE, servings: '0' })).toEqual(['servings']);
  });

  it('loads an existing entry', () => {
    const entry: PlanEntry = {
      id: RECIPE,
      date: '2026-11-04',
      slot: 'lunch',
      recipe: null,
      label: 'Eating out',
      servings: null,
      sortOrder: 0,
    };
    expect(toPlanEntryFormValues(entry, { date: 'x', slot: 'dinner' })).toMatchObject({
      date: '2026-11-04',
      slot: 'lunch',
      mode: 'note',
      label: 'Eating out',
    });
  });
});

describe('SettingsFormSchema', () => {
  it('round-trips and validates', () => {
    const values = toSettingsFormValues({ householdSize: 4, weekStartsOn: 1 });
    expect(SettingsFormSchema.parse(values)).toEqual({ householdSize: 4, weekStartsOn: 1 });
    expect(SettingsFormSchema.safeParse({ ...values, householdSize: '' }).success).toBe(false);
    expect(SettingsFormSchema.safeParse({ ...values, householdSize: '50' }).success).toBe(false);
  });
});

describe('calendar labels', () => {
  it('formats plain dates without shifting the day', () => {
    // Formatting in UTC: a Sunday stays Sunday whatever the machine's time zone.
    expect(dayLabel('2026-11-01')).toMatch(/Sun/);
    expect(rangeLabel('2026-11-01', '2026-11-07')).toMatch(/Nov 1 – 7/);
    expect(rangeLabel('2026-10-29', '2026-11-04')).toMatch(/Oct 29 – Nov 4/);
  });

  it('reads today from the local clock', () => {
    expect(todayLocal(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
