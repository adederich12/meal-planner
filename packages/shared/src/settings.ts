import { z } from 'zod';

/** 0 = Sunday … 6 = Saturday, matching Date.getDay() and dates.ts. */
export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Household settings (DESIGN §4.7). Also the PUT body: the page always sends both. */
export const SettingsSchema = z.object({
  /** Default servings for planned meals. */
  householdSize: z.number().int().min(1).max(20),
  /** First day of the planner week. */
  weekStartsOn: z.number().int().min(0).max(6),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** Used until the settings are first saved. Matches the table defaults. */
export const DEFAULT_SETTINGS: Settings = { householdSize: 2, weekStartsOn: 0 };
