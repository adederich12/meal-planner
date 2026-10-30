import { z } from 'zod';
import {
  ShoppingExtraSchema,
  ShoppingListSchema,
  type ShoppingExtraInput,
  type ShoppingMark,
} from '@meal-planner/shared';
import { apiClient, type ApiClient } from '../lib/api-client';

/** Talks to the shopping list endpoints. Components use this through query hooks. */
export function createShoppingService(client: ApiClient = apiClient) {
  return {
    getWeek: (weekStart: string) =>
      client.get(ShoppingListSchema, `/api/shopping/weeks/${weekStart}`),
    setMark: (weekStart: string, ingredientId: string, mark: ShoppingMark | null) =>
      client.put(z.undefined(), `/api/shopping/weeks/${weekStart}/marks/${ingredientId}`, {
        mark,
      }),
    addExtra: (weekStart: string, input: ShoppingExtraInput) =>
      client.post(ShoppingExtraSchema, `/api/shopping/weeks/${weekStart}/extras`, input),
    replaceExtra: (id: string, input: ShoppingExtraInput) =>
      client.put(ShoppingExtraSchema, `/api/shopping/extras/${id}`, input),
    removeExtra: (id: string) => client.del(z.undefined(), `/api/shopping/extras/${id}`),
  };
}

export const shoppingService = createShoppingService();
