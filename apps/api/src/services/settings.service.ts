import { DEFAULT_SETTINGS, type Settings } from '@meal-planner/shared';
import type { AppDeps } from '../app.js';
import { settings } from '../db/schema.js';

/** Household settings (DESIGN §4.7): one row, created on first save. */
export function createSettingsService({ db }: Pick<AppDeps, 'db'>) {
  function get(): Settings {
    const row = db
      .select({ householdSize: settings.householdSize, weekStartsOn: settings.weekStartsOn })
      .from(settings)
      .get();
    return row ?? DEFAULT_SETTINGS;
  }

  function replace(input: Settings): Settings {
    db.insert(settings)
      .values({ id: 1, ...input })
      .onConflictDoUpdate({ target: settings.id, set: input })
      .run();
    return get();
  }

  return { get, replace };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
