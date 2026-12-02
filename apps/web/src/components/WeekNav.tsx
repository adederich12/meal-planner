import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays } from '@meal-planner/shared';
import { Button } from '@/components/ui/button';
import { rangeLabel } from '@/lib/calendar';

/** "‹ Nov 1 – 7 ›", plus a way back when you've wandered off this week. */
export function WeekNav({
  dates,
  weekStart,
  thisWeek,
  onGo,
}: {
  dates: string[];
  weekStart: string;
  thisWeek: string;
  onGo: (weekStart: string) => void;
}) {
  const range = rangeLabel(dates[0]!, dates[6]!);
  return (
    <>
      {/* Paper has no buttons, but still needs to say which week it is. */}
      <span className="text-foreground hidden tabular-nums print:inline">{range}</span>
      <div className="flex items-center gap-1 print:hidden">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous week"
          onClick={() => onGo(addDays(weekStart, -7))}
        >
          <ChevronLeft />
        </Button>
        <span className="text-foreground min-w-28 text-center tabular-nums">{range}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next week"
          onClick={() => onGo(addDays(weekStart, 7))}
        >
          <ChevronRight />
        </Button>
        {weekStart !== thisWeek && (
          <Button variant="link" size="sm" onClick={() => onGo(thisWeek)}>
            Back to this week
          </Button>
        )}
      </div>
    </>
  );
}
