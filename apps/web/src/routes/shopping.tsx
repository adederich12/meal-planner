import type { ReactNode } from 'react';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CalendarDateSchema,
  INGREDIENT_CATEGORIES,
  type IngredientCategory,
  type ShoppingExtra,
  type ShoppingItem,
  type ShoppingList,
} from '@meal-planner/shared';
import { CATEGORY_LABELS } from '@/components/ingredients/format';
import { PageHeader } from '@/components/PageHeader';
import { AddExtraForm } from '@/components/shopping/AddExtraForm';
import { ExportButtons } from '@/components/shopping/ExportButtons';
import { ExtraRow, ItemRow } from '@/components/shopping/ShoppingRows';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { WeekNav } from '@/components/WeekNav';
import { resolveWeek, todayLocal } from '@/lib/calendar';
import { settingsQuery } from '@/queries/plan.queries';
import {
  shoppingListQuery,
  useRemindersSync,
  useRemoveExtra,
  useReplaceExtra,
  useSetMark,
} from '@/queries/shopping.queries';
import { healthQuery } from '@/queries/system.queries';

const SearchSchema = z.object({
  /** Any date in the week to show. Absent = this week. */
  week: CalendarDateSchema.optional().catch(undefined),
});

export const Route = createFileRoute('/shopping')({
  validateSearch: SearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery()),
  component: ShoppingPage,
});

function ShoppingPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { thisWeek, weekStart, dates, title } = resolveWeek(
    search.week,
    todayLocal(),
    settings.weekStartsOn,
  );
  const goTo = (start: string) =>
    void navigate({ search: { week: start === thisWeek ? undefined : start } });

  const { data, isPending, isError, error, isPlaceholderData } = useQuery(
    shoppingListQuery(weekStart),
  );
  const list = isPlaceholderData ? undefined : data;
  const { data: health } = useQuery(healthQuery());
  const remindersSync = useRemindersSync(weekStart, health?.features.reminders ?? false);

  return (
    <>
      <PageHeader
        title={title ? `Shopping · ${title.toLowerCase()}` : 'Shopping list'}
        actions={
          list && list.items.length + list.extras.length > 0 ? (
            <>
              <ExportButtons list={list} weekStart={weekStart} />
              <Button variant="outline" onClick={() => window.print()} className="print:hidden">
                <Printer /> Print
              </Button>
            </>
          ) : null
        }
      >
        <WeekNav dates={dates} weekStart={weekStart} thisWeek={thisWeek} onGo={goTo} />
        {remindersSync.isError && (
          <p className="text-destructive mt-1 max-w-prose print:hidden">
            Couldn’t check for ticks: {remindersSync.error.message}
          </p>
        )}
      </PageHeader>

      {isError ? (
        <p className="text-destructive text-sm">Couldn’t load the list: {error.message}</p>
      ) : isPending || !list ? (
        <div className="grid max-w-2xl gap-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-40" />
          <Skeleton className="h-28" />
        </div>
      ) : (
        <ListBody list={list} weekStart={weekStart} />
      )}
    </>
  );
}

function ListBody({ list, weekStart }: { list: ShoppingList; weekStart: string }) {
  const setMark = useSetMark(weekStart);
  const replaceExtra = useReplaceExtra(weekStart);
  const removeExtra = useRemoveExtra(weekStart);
  const onError = (e: Error) => toast.error(e.message);

  const toBuy = list.items.filter((i) => !i.isStaple && i.mark !== 'have');
  const staples = list.items.filter((i) => i.isStaple && i.mark !== 'have');
  const have = list.items.filter((i) => i.mark === 'have');
  const wanted = [...toBuy, ...list.extras];
  const bought = wanted.filter((x) => ('mark' in x ? x.mark === 'bought' : x.bought)).length;

  const itemRow = (item: ShoppingItem) => (
    <ItemRow
      key={item.ingredientId}
      item={item}
      onMark={(mark) => setMark.mutate({ ingredientId: item.ingredientId, mark }, { onError })}
    />
  );
  const extraRow = (extra: ShoppingExtra) => (
    <ExtraRow
      key={extra.id}
      extra={extra}
      onChange={(next) => replaceExtra.mutate(next, { onError })}
      onRemove={() => removeExtra.mutate(extra.id, { onError })}
    />
  );

  return (
    // On paper: two newspaper-style columns of sections, in smaller type.
    <div className="grid max-w-2xl gap-5 print:block print:max-w-none print:columns-2 print:gap-x-8 print:text-[10pt] print:leading-snug">
      <div className="grid gap-3 print:hidden">
        <p className="text-muted-foreground text-sm print:hidden">
          {list.recipeMeals === 0 ? (
            <>
              No recipes planned this week.{' '}
              <Link
                to="/"
                search={{ week: weekStart }}
                className="text-foreground underline underline-offset-2"
              >
                Plan some meals
              </Link>{' '}
              and their ingredients show up here.
            </>
          ) : (
            <>
              From {list.recipeMeals} planned meal{list.recipeMeals === 1 ? '' : 's'}
              {wanted.length > 0 && ` · ${bought} of ${wanted.length} bought`}
            </>
          )}
        </p>
        <AddExtraForm weekStart={weekStart} />
      </div>

      {INGREDIENT_CATEGORIES.map((category) => {
        const items = byBought(
          toBuy.filter((i) => i.category === category),
          (i) => i.mark === 'bought',
        );
        const extras = byBought(
          list.extras.filter((e) => e.category === category),
          (e) => e.bought,
        );
        if (items.length + extras.length === 0) return null;
        return (
          <Section key={category} title={CATEGORY_LABELS[category as IngredientCategory]}>
            {items.map(itemRow)}
            {extras.map(extraRow)}
          </Section>
        );
      })}

      {staples.length > 0 && (
        <Collapsible
          title={`Staples (${staples.length})`}
          hint="Usually on hand, so not counted above. Tick any you need to buy."
        >
          {staples.map(itemRow)}
        </Collapsible>
      )}

      {have.length > 0 && (
        <Collapsible title={`Already have (${have.length})`} hint="Tap “Need it” to put one back.">
          {have.map(itemRow)}
        </Collapsible>
      )}
    </div>
  );
}

/** Bought things sink to the bottom of their section, so what's left stays on top. */
function byBought<T>(rows: T[], isBought: (row: T) => boolean): T[] {
  return [...rows.filter((r) => !isBought(r)), ...rows.filter(isBought)];
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card rounded-lg border px-4 py-2 print:mb-3 print:break-inside-avoid print:border-0 print:p-0">
      <h2 className="text-muted-foreground pt-1 text-xs font-medium tracking-wide uppercase print:pt-0 print:pb-0.5 print:text-[8pt]">
        {title}
      </h2>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}

function Collapsible({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <details className="group bg-card rounded-lg border px-4 py-2 print:hidden">
      <summary className="text-muted-foreground cursor-pointer py-1 text-xs font-medium tracking-wide uppercase">
        {title}
      </summary>
      <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      <ul className="divide-y">{children}</ul>
    </details>
  );
}
