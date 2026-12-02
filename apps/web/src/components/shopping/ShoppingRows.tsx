import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { ShoppingExtra, ShoppingItem, ShoppingMark } from '@meal-planner/shared';
import { SLOT_LABELS } from '@/components/planner/format';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from 'cn';
import { weekdayShort } from '@/lib/calendar';

function Row({
  bought,
  onBought,
  label,
  amount,
  action,
  details,
}: {
  bought: boolean;
  onBought: (bought: boolean) => void;
  label: string;
  amount?: ReactNode;
  action: ReactNode;
  details?: ReactNode;
}) {
  return (
    // Bought rows don't print: the paper list is what's left to get.
    <li className={cn('py-2 print:py-0.5', bought && 'print:hidden')}>
      <div className="flex items-center gap-3 print:gap-2">
        <Checkbox
          checked={bought}
          onCheckedChange={(v) => onBought(v === true)}
          aria-label={`Bought ${label}`}
          // Smaller on paper, with a border dark enough to print.
          className="print:border-foreground/50 print:size-3 print:rounded-[2px]"
        />
        <div
          className={cn(
            'flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3',
            bought && 'text-muted-foreground line-through',
          )}
        >
          <span className="min-w-0">{label}</span>
          {amount && (
            <span className="text-muted-foreground text-sm tabular-nums print:text-[9pt]">
              {amount}
            </span>
          )}
        </div>
        <div className="shrink-0 print:hidden">{action}</div>
      </div>
      {details}
    </li>
  );
}

/** A recipe ingredient: tick when bought, or set aside as already at home. */
export function ItemRow({
  item,
  onMark,
}: {
  item: ShoppingItem;
  onMark: (mark: ShoppingMark | null) => void;
}) {
  const have = item.mark === 'have';
  const measured = item.amounts.map((a) => a.text).join(' + ');
  const amountText = !item.unmeasured
    ? measured
    : measured
      ? `${measured} + to taste`
      : 'as needed';

  return (
    <Row
      bought={item.mark === 'bought'}
      onBought={(bought) => onMark(bought ? 'bought' : null)}
      label={item.name}
      amount={amountText}
      action={
        <Button variant="ghost" size="sm" onClick={() => onMark(have ? null : 'have')}>
          {have ? 'Need it' : 'Have it'}
        </Button>
      }
      details={
        <details className="group text-muted-foreground ml-7 text-xs print:hidden">
          <summary className="w-fit cursor-pointer list-none py-0.5 underline-offset-2 hover:underline">
            {item.sources.length === 1
              ? `For ${item.sources[0]!.recipeName}`
              : `For ${item.sources.length} meals`}
            <span className="ml-1 inline-block transition-transform group-open:rotate-90">›</span>
          </summary>
          <ul className="mt-1 grid gap-0.5">
            {item.sources.map((s, i) => (
              <li key={i}>
                {weekdayShort(s.date)} {SLOT_LABELS[s.slot].toLowerCase()} · {s.recipeName}
                {': '}
                {s.amountText ?? 'to taste'}
              </li>
            ))}
          </ul>
        </details>
      }
    />
  );
}

/** Something added by hand (paper towels). */
export function ExtraRow({
  extra,
  onChange,
  onRemove,
}: {
  extra: ShoppingExtra;
  onChange: (extra: ShoppingExtra) => void;
  onRemove: () => void;
}) {
  return (
    <Row
      bought={extra.bought}
      onBought={(bought) => onChange({ ...extra, bought })}
      label={extra.text}
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${extra.text}`}
          onClick={onRemove}
        >
          <X />
        </Button>
      }
    />
  );
}
