import { z } from 'zod';
import {
  CopyWeekResultSchema,
  PlanEntrySchema,
  PlanWeekSchema,
  SettingsSchema,
  type PlanEntryInput,
  type Settings,
} from '@meal-planner/shared';
import { apiClient, type ApiClient } from '../lib/api-client';

/** Talks to the planner and settings endpoints. Components use this through query hooks. */
export function createPlanService(client: ApiClient = apiClient) {
  return {
    getSettings: () => client.get(SettingsSchema, '/api/settings'),
    saveSettings: (input: Settings) => client.put(SettingsSchema, '/api/settings', input),

    getWeek: (weekStart: string) => client.get(PlanWeekSchema, `/api/plan/weeks/${weekStart}`),
    copyPreviousWeek: (weekStart: string) =>
      client.post(CopyWeekResultSchema, `/api/plan/weeks/${weekStart}/copy-previous`),
    createEntry: (input: PlanEntryInput) =>
      client.post(PlanEntrySchema, '/api/plan/entries', input),
    replaceEntry: (id: string, input: PlanEntryInput) =>
      client.put(PlanEntrySchema, `/api/plan/entries/${id}`, input),
    removeEntry: (id: string) => client.del(z.undefined(), `/api/plan/entries/${id}`),
  };
}

export const planService = createPlanService();
