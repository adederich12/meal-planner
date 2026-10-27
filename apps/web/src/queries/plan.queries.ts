import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { PlanEntryInput, Settings } from '@meal-planner/shared';
import { planService } from '../services/plan.service';
import { planKeys, settingsKeys } from './keys';

export const settingsQuery = () =>
  queryOptions({ queryKey: settingsKeys.all, queryFn: planService.getSettings });

export const planWeekQuery = (weekStart: string) =>
  queryOptions({
    queryKey: planKeys.week(weekStart),
    queryFn: () => planService.getWeek(weekStart),
    // Keep last week on screen while the next one loads, instead of flashing empty.
    placeholderData: keepPreviousData,
  });

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Settings) => planService.saveSettings(input),
    onSuccess: (saved) => {
      qc.setQueryData(settingsKeys.all, saved);
      // A different week start regroups the planner.
      return qc.invalidateQueries({ queryKey: planKeys.all });
    },
  });
}

/** Any change to entries can touch two weeks (a move), so refresh every cached week. */
function useInvalidatePlan() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: planKeys.all });
}

export function useCreateEntry() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: (input: PlanEntryInput) => planService.createEntry(input),
    onSuccess: invalidate,
  });
}

export function useReplaceEntry() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PlanEntryInput }) =>
      planService.replaceEntry(id, input),
    onSuccess: invalidate,
  });
}

export function useRemoveEntry() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: (id: string) => planService.removeEntry(id),
    onSuccess: invalidate,
  });
}

export function useCopyPreviousWeek() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: (weekStart: string) => planService.copyPreviousWeek(weekStart),
    onSuccess: invalidate,
  });
}
