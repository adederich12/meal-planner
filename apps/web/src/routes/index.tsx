import { useState } from 'react';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { CalendarDateSchema, type MealSlot, type PlanEntry } from '@meal-planner/shared';
import { ConfirmButton } from '@/components/ConfirmButton';
import { PageHeader } from '@/components/PageHeader';
import { DayCard } from '@/components/planner/DayCard';
import { EntryDialog } from '@/components/planner/EntryDialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { WeekNav } from '@/components/WeekNav';
import { resolveWeek, todayLocal } from '@/lib/calendar';
import { planWeekQuery, settingsQuery, useCopyPreviousWeek } from '@/queries/plan.queries';

const SearchSchema = z.object({
  /** Any date in the week to show. Absent = this week. */
  week: CalendarDateSchema.optional().catch(undefined),
});

export const Route = createFileRoute('/')({
  validateSearch: SearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery()),
  component: PlannerPage,
});

type DialogState = { entry?: PlanEntry; date: string; slot: MealSlot } | null;

function PlannerPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: settings } = useSuspenseQuery(settingsQuery());

  const today = todayLocal();
  const { thisWeek, weekStart, dates, title } = resolveWeek(
    search.week,
    today,
    settings.weekStartsOn,
  );
  const goTo = (start: string) =>
    void navigate({ search: { week: start === thisWeek ? undefined : start } });

  const { data, isPending, isError, error, isPlaceholderData } = useQuery(planWeekQuery(weekStart));
  const entries = isPlaceholderData ? [] : (data?.entries ?? []);
  const copy = useCopyPreviousWeek();
  const [dialog, setDialog] = useState<DialogState>(null);

  const copyLastWeek = () =>
    copy.mutate(weekStart, {
      onSuccess: ({ copied, skipped }) =>
        copied === 0 && skipped === 0
          ? toast.info('Nothing was planned the week before.')
          : toast.success(
              `Copied ${copied} meal${copied === 1 ? '' : 's'}` +
                (skipped ? ` (skipped ${skipped} with an archived recipe)` : ''),
            ),
      onError: (e) => toast.error(e.message),
    });

  return (
    <>
      <PageHeader
        title={title ?? 'Week'}
        actions={
          entries.length > 0 ? (
            <ConfirmButton
              variant="outline"
              size="default"
              title="Copy last week into this week?"
              description="Last week’s meals are added alongside what’s already planned here."
              confirmLabel="Copy"
              onConfirm={copyLastWeek}
            >
              <Copy /> Copy last week
            </ConfirmButton>
          ) : (
            <Button variant="outline" onClick={copyLastWeek} disabled={copy.isPending}>
              <Copy /> Copy last week
            </Button>
          )
        }
      >
        <WeekNav dates={dates} weekStart={weekStart} thisWeek={thisWeek} onGo={goTo} />
      </PageHeader>

      {isError ? (
        <p className="text-destructive text-sm">Couldn’t load the plan: {error.message}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
          {dates.map((date) =>
            isPending ? (
              <Skeleton key={date} className="h-28" />
            ) : (
              <DayCard
                key={date}
                date={date}
                isToday={date === today}
                entries={entries.filter((e) => e.date === date)}
                householdSize={settings.householdSize}
                onAdd={() => setDialog({ date, slot: 'dinner' })}
                onEdit={(entry) => setDialog({ entry, date: entry.date, slot: entry.slot })}
              />
            ),
          )}
        </div>
      )}

      <EntryDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        dates={dates}
        entry={dialog?.entry}
        defaults={{ date: dialog?.date ?? dates[0]!, slot: dialog?.slot ?? 'dinner' }}
        householdSize={settings.householdSize}
      />
    </>
  );
}
