import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  ApiErrorSchema,
  CalendarDateSchema,
  RemindersExportResultSchema,
  RemindersSyncResultSchema,
  ShoppingExtraInputSchema,
  ShoppingExtraSchema,
  ShoppingListSchema,
  ShoppingMarkInputSchema,
} from '@meal-planner/shared';
import type { AppDeps } from '../app.js';
import { createShoppingService } from '../services/shopping/shopping.service.js';

const WeekParams = z.object({ weekStart: CalendarDateSchema });
const MarkParams = WeekParams.extend({ ingredientId: z.uuid() });
const IdParams = z.object({ id: z.uuid() });

export function shoppingRoutes(deps: AppDeps): FastifyPluginAsyncZod {
  const shopping = createShoppingService(deps);

  return async (app) => {
    app.get(
      '/shopping/weeks/:weekStart',
      {
        schema: {
          tags: ['shopping'],
          summary: 'The combined shopping list for the week starting at weekStart',
          description:
            'Computed from the plan on every request. Optional recipe lines are left out; staples are included and flagged.',
          params: WeekParams,
          response: { 200: ShoppingListSchema },
        },
      },
      async (req) => shopping.week(req.params.weekStart),
    );

    app.put(
      '/shopping/weeks/:weekStart/marks/:ingredientId',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Mark an ingredient bought or already-have for the week (null clears it)',
          params: MarkParams,
          body: ShoppingMarkInputSchema,
          response: { 204: z.null(), 404: ApiErrorSchema },
        },
      },
      async (req, reply) => {
        shopping.setMark(req.params.weekStart, req.params.ingredientId, req.body.mark);
        return reply.status(204).send(null);
      },
    );

    app.post(
      '/shopping/weeks/:weekStart/extras',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Add a non-recipe item to the week’s list',
          params: WeekParams,
          body: ShoppingExtraInputSchema,
          response: { 201: ShoppingExtraSchema },
        },
      },
      async (req, reply) =>
        reply.status(201).send(shopping.addExtra(req.params.weekStart, req.body)),
    );

    app.post(
      '/shopping/weeks/:weekStart/reminders',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Add what’s left to buy to Apple Reminders on the Mac running the app',
          description:
            'Creates one Reminders list per week. Running it again adds new items and updates amounts; it never duplicates or deletes. Ticks made in Reminders are picked up first.',
          params: WeekParams,
          // Requiring a JSON body makes browsers preflight cross-site calls, which
          // fail, so another website can't trigger this (CSRF).
          body: z.object({}),
          response: {
            200: RemindersExportResultSchema,
            400: ApiErrorSchema,
            502: ApiErrorSchema,
          },
        },
      },
      async (req) => shopping.exportToReminders(req.params.weekStart),
    );

    app.post(
      '/shopping/weeks/:weekStart/reminders/sync',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Mark items ticked in Apple Reminders as bought',
          description:
            'Applies only what changed in Reminders since the last check. Does nothing for a week that was never added to Reminders.',
          params: WeekParams,
          body: z.object({}), // As above: forces a preflight.
          response: {
            200: RemindersSyncResultSchema,
            400: ApiErrorSchema,
            502: ApiErrorSchema,
          },
        },
      },
      async (req) => shopping.syncFromReminders(req.params.weekStart),
    );

    app.put(
      '/shopping/extras/:id',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Replace an extra item (rename, recategorise, tick off)',
          params: IdParams,
          body: ShoppingExtraInputSchema,
          response: { 200: ShoppingExtraSchema, 404: ApiErrorSchema },
        },
      },
      async (req) => shopping.replaceExtra(req.params.id, req.body),
    );

    app.delete(
      '/shopping/extras/:id',
      {
        schema: {
          tags: ['shopping'],
          summary: 'Remove an extra item',
          params: IdParams,
          response: { 204: z.null(), 404: ApiErrorSchema },
        },
      },
      async (req, reply) => {
        shopping.removeExtra(req.params.id);
        return reply.status(204).send(null);
      },
    );
  };
}
