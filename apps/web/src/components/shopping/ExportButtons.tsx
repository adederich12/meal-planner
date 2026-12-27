import { useQuery } from '@tanstack/react-query';
import { Copy, ListTodo } from 'lucide-react';
import { toast } from 'sonner';
import { shoppingExportLines, shoppingExportText, type ShoppingList } from '@meal-planner/shared';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/copy-text';
import { useExportToReminders } from '@/queries/shopping.queries';
import { healthQuery } from '@/queries/system.queries';

/** Ways to take the list to the store: Apple Reminders, or plain text (DESIGN §4.9). */
export function ExportButtons({ list, weekStart }: { list: ShoppingList; weekStart: string }) {
  const { data: health } = useQuery(healthQuery());
  const toReminders = useExportToReminders(weekStart);
  const lines = shoppingExportLines(list);
  const nothingToBuy = lines.length === 0;

  const copy = () =>
    copyText(shoppingExportText(lines)).then(
      () => toast.success(`Copied ${countItems(lines.length)}`),
      () => toast.error('Couldn’t copy the list'),
    );

  const addToReminders = () =>
    toReminders.mutate(undefined, {
      onSuccess: ({ listName, added, updated }) => {
        const changes = [
          added > 0 && `Added ${countItems(added)}`,
          updated > 0 && `Updated ${countItems(updated)}`,
        ].filter(Boolean);
        toast.success(changes.join(' · ') || 'Reminders is already up to date', {
          description: `In the “${listName}” list`,
        });
      },
      onError: (e) => toast.error(e.message),
    });

  return (
    <>
      {health?.features.reminders && (
        <Button
          variant="outline"
          onClick={addToReminders}
          disabled={nothingToBuy || toReminders.isPending}
          aria-label="Add to Reminders"
        >
          <ListTodo /> {toReminders.isPending ? 'Adding…' : 'Reminders'}
        </Button>
      )}
      <Button variant="outline" onClick={copy} disabled={nothingToBuy} aria-label="Copy list">
        <Copy /> Copy
      </Button>
    </>
  );
}

const countItems = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
