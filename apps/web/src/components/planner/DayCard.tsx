import { Link } from '@tanstack/react-router';
import { Pencil, Plus } from 'lucide-react';
import { cn } from 'cn';
import { MEAL_SLOTS, type PlanEntry } from '@meal-planner/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { dayLabel } from '@/lib/calendar';
import { SLOT_LABELS } from './format';

/** One day of the planner: its meals grouped by slot, and an Add button. */
export function DayCard({
  date,
  entries,
  isToday,
  householdSize,
  onAdd,
  onEdit,
}: {
  date: string;
  entries: PlanEntry[];
  isToday: boolean;
  householdSize: number;
  onAdd: () => void;
  onEdit: (entry: PlanEntry) => void;
}) {
  const slots = MEAL_SLOTS.map((slot) => ({
    slot,
    entries: entries.filter((e) => e.slot === slot),
  })).filter((s) => s.entries.length > 0);

  return (
    <section
      aria-label={dayLabel(date)}
      className={cn(
        'bg-card flex flex-col rounded-lg border',
        isToday && 'border-foreground/30 ring-foreground/10 ring-2',
      )}
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          {dayLabel(date)}
          {isToday && <Badge>Today</Badge>}
        </h2>
        <Button
          variant="ghost"
          size="xs"
          onClick={onAdd}
          aria-label={`Add a meal on ${dayLabel(date)}`}
        >
          <Plus /> Add
        </Button>
      </header>

      {slots.length === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="text-muted-foreground hover:bg-muted/40 flex-1 px-3 py-4 text-left text-sm"
        >
          Nothing planned
        </button>
      ) : (
        <div className="grid gap-2 px-3 py-2">
          {slots.map(({ slot, entries: inSlot }) => (
            <div key={slot}>
              <div className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
                {SLOT_LABELS[slot]}
              </div>
              <ul className="grid">
                {inSlot.map((e) => (
                  <EntryRow
                    key={e.id}
                    entry={e}
                    householdSize={householdSize}
                    onEdit={() => onEdit(e)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function EntryRow({
  entry: e,
  householdSize,
  onEdit,
}: {
  entry: PlanEntry;
  householdSize: number;
  onEdit: () => void;
}) {
  const servings = e.servings ?? householdSize;
  return (
    <li className="group flex items-start gap-1">
      <div className="min-w-0 flex-1 py-1 text-sm">
        {e.recipe ? (
          <>
            <Link
              to="/recipes/$recipeId"
              params={{ recipeId: e.recipe.id }}
              // Open the recipe already scaled to this meal's servings.
              search={servings === e.recipe.servings ? {} : { servings }}
              className={cn(
                'font-medium underline-offset-2 hover:underline',
                e.recipe.archivedAt && 'text-muted-foreground',
              )}
            >
              {e.recipe.name}
            </Link>
            <span className="text-muted-foreground"> · {servings}</span>
            {e.recipe.archivedAt && (
              <Badge variant="outline" className="ml-1">
                archived
              </Badge>
            )}
            {e.label && <div className="text-muted-foreground text-xs">{e.label}</div>}
          </>
        ) : (
          <span className="italic">{e.label}</span>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-xs"
        className="mt-0.5 shrink-0"
        aria-label={`Edit ${e.recipe?.name ?? e.label}`}
        onClick={onEdit}
      >
        <Pencil />
      </Button>
    </li>
  );
}
