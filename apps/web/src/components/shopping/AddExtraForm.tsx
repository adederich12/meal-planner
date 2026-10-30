import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import {
  INGREDIENT_CATEGORIES,
  ShoppingExtraInputSchema,
  type ShoppingExtraInput,
} from '@meal-planner/shared';
import { CATEGORY_LABELS } from '@/components/ingredients/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAddExtra } from '@/queries/shopping.queries';

/** One line: "paper towels" + store section. The section is kept for the next item. */
export function AddExtraForm({ weekStart }: { weekStart: string }) {
  const add = useAddExtra(weekStart);
  const { register, control, handleSubmit, resetField, formState } = useForm<
    ShoppingExtraInput,
    unknown,
    z.output<typeof ShoppingExtraInputSchema>
  >({
    resolver: zodResolver(ShoppingExtraInputSchema),
    defaultValues: { text: '', category: 'other' },
  });

  const submit = handleSubmit((input) =>
    add.mutate(input, {
      onSuccess: () => resetField('text'),
      onError: (e) => toast.error(e.message),
    }),
  );

  return (
    <form onSubmit={submit} className="flex flex-wrap gap-2 print:hidden" noValidate>
      <Input
        {...register('text')}
        placeholder="Add something else: paper towels, coffee…"
        aria-label="Item to add"
        aria-invalid={formState.errors.text ? true : undefined}
        autoComplete="off"
        className="min-w-48 flex-1"
      />
      <Controller
        control={control}
        name="category"
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger className="w-36" aria-label="Store section">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INGREDIENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
      <Button type="submit" variant="outline" disabled={add.isPending}>
        <Plus /> Add
      </Button>
    </form>
  );
}
