import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  ApiErrorSchema,
  CalendarDateSchema,
  CopyWeekResultSchema,
  PlanEntryInputSchema,
  PlanEntrySchema,
  PlanWeekSchema,
  SettingsSchema,
} from '@meal-planner/shared';
import type { AppDeps } from '../app.js';
import { createPlanService } from '../services/plan.service.js';
import { createSettingsService } from '../services/settings.service.js';

const WeekParams = z.object({ weekStart: CalendarDateSchema });
const IdParams = z.object({ id: z.uuid() });

export function planRoutes(deps: AppDeps): FastifyPluginAsyncZod {
  const plan = createPlanService(deps);
  const settings = createSettingsService(deps);

  return async (app) => {
    app.get(
      '/settings',
      {
        schema: {
          tags: ['settings'],
          summary: 'Household settings',
          response: { 200: SettingsSchema },
        },
      },
      async () => settings.get(),
    );

    app.put(
      '/settings',
      {
        schema: {
          tags: ['settings'],
          summary: 'Save household settings',
          body: SettingsSchema,
          response: { 200: SettingsSchema },
        },
      },
      async (req) => settings.replace(req.body),
    );

    app.get(
      '/plan/weeks/:weekStart',
      {
        schema: {
          tags: ['planner'],
          summary: 'The seven days starting at weekStart and their planned meals',
          params: WeekParams,
          response: { 200: PlanWeekSchema },
        },
      },
      async (req) => plan.week(req.params.weekStart),
    );

    app.post(
      '/plan/weeks/:weekStart/copy-previous',
      {
        schema: {
          tags: ['planner'],
          summary: 'Copy the previous week’s meals into this week',
          description:
            'Adds to anything already planned. Meals whose recipe is now archived are skipped.',
          params: WeekParams,
          response: { 200: CopyWeekResultSchema },
        },
      },
      async (req) => plan.copyPreviousWeek(req.params.weekStart),
    );

    app.post(
      '/plan/entries',
      {
        schema: {
          tags: ['planner'],
          summary: 'Plan a meal',
          body: PlanEntryInputSchema,
          response: { 201: PlanEntrySchema, 400: ApiErrorSchema },
        },
      },
      async (req, reply) => reply.status(201).send(plan.create(req.body)),
    );

    app.put(
      '/plan/entries/:id',
      {
        schema: {
          tags: ['planner'],
          summary: 'Replace a planned meal (edit or move it)',
          params: IdParams,
          body: PlanEntryInputSchema,
          response: { 200: PlanEntrySchema, 400: ApiErrorSchema, 404: ApiErrorSchema },
        },
      },
      async (req) => plan.replace(req.params.id, req.body),
    );

    app.delete(
      '/plan/entries/:id',
      {
        schema: {
          tags: ['planner'],
          summary: 'Remove a planned meal',
          params: IdParams,
          response: { 204: z.null(), 404: ApiErrorSchema },
        },
      },
      async (req, reply) => {
        plan.remove(req.params.id);
        return reply.status(204).send(null);
      },
    );
  };
}
