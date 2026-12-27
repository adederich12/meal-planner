import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { ShoppingExtra, ShoppingList, ShoppingMark } from '@meal-planner/shared';
import { shoppingService } from '../services/shopping.service';
import { shoppingKeys } from './keys';

export const shoppingListQuery = (weekStart: string) =>
  queryOptions({
    queryKey: shoppingKeys.week(weekStart),
    queryFn: () => shoppingService.getWeek(weekStart),
    placeholderData: keepPreviousData,
  });

/**
 * Optimistic update: change the cached list right away (a tick in the store
 * should feel instant, even on slow Wi-Fi), roll back if the server says no,
 * and refetch either way so the cache ends up matching the server.
 */
function useOptimisticListMutation<TVars>(
  weekStart: string,
  mutationFn: (vars: TVars) => Promise<unknown>,
  apply: (list: ShoppingList, vars: TVars) => ShoppingList,
) {
  const qc = useQueryClient();
  const key = shoppingKeys.week(weekStart);
  return useMutation({
    mutationFn,
    onMutate: async (vars: TVars) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ShoppingList>(key);
      if (previous) qc.setQueryData(key, apply(previous, vars));
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: () => invalidateWeek(qc, weekStart),
  });
}

const invalidateWeek = (qc: QueryClient, weekStart: string) =>
  qc.invalidateQueries({ queryKey: shoppingKeys.week(weekStart) });

export function useSetMark(weekStart: string) {
  return useOptimisticListMutation(
    weekStart,
    ({ ingredientId, mark }: { ingredientId: string; mark: ShoppingMark | null }) =>
      shoppingService.setMark(weekStart, ingredientId, mark),
    (list, { ingredientId, mark }) => ({
      ...list,
      items: list.items.map((i) => (i.ingredientId === ingredientId ? { ...i, mark } : i)),
    }),
  );
}

export function useReplaceExtra(weekStart: string) {
  return useOptimisticListMutation(
    weekStart,
    (extra: ShoppingExtra) => shoppingService.replaceExtra(extra.id, extra),
    (list, extra) => ({
      ...list,
      extras: list.extras.map((e) => (e.id === extra.id ? extra : e)),
    }),
  );
}

export function useRemoveExtra(weekStart: string) {
  return useOptimisticListMutation(
    weekStart,
    (id: string) => shoppingService.removeExtra(id),
    (list, id) => ({ ...list, extras: list.extras.filter((e) => e.id !== id) }),
  );
}

/** Not optimistic: the new extra needs the id the server gives it. */
export function useAddExtra(weekStart: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Pick<ShoppingExtra, 'text' | 'category'>) =>
      shoppingService.addExtra(weekStart, input),
    onSuccess: () => invalidateWeek(qc, weekStart),
  });
}

/** Changes nothing in the app, so there's no cache to refresh. */
export function useExportToReminders(weekStart: string) {
  return useMutation({ mutationFn: () => shoppingService.exportToReminders(weekStart) });
}
