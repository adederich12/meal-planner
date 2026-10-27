import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { MEAL_SLOTS, type MealSlot, type PlanEntry } from '@meal-planner/shared';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  PlanEntryFormSchema,
  toPlanEntryFormValues,
  type PlanEntryFormOutput,
  type PlanEntryFormValues,
} from '@/forms/plan-entry-form';
import { dayLabel } from '@/lib/calendar';
import { useCreateEntry, useRemoveEntry, useReplaceEntry } from '@/queries/plan.queries';
import { recipesQuery } from '@/queries/recipes.queries';
import { SLOT_LABELS } from './format';

/** Add, edit, move, or remove a planned meal. */
export function EntryDialog({
  open,
  onOpenChange,
  dates,
  entry,
  defaults,
  householdSize,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The week's seven dates, for the day picker. */
  dates: string[];
  /** Edit this one; omit to add. */
  entry?: PlanEntry | undefined;
  defaults: { date: string; slot: MealSlot };
  householdSize: number;
}) {
  const form = useForm<PlanEntryFormValues, unknown, PlanEntryFormOutput>({
    resolver: zodResolver(PlanEntryFormSchema),
    defaultValues: toPlanEntryFormValues(entry, defaults),
  });
  const { control, register, handleSubmit, reset, formState } = form;
  const mode = useWatch({ control, name: 'mode' });

  // Fresh values each time it opens; the dialog stays mounted between uses.
  useEffect(() => {
    if (open) reset(toPlanEntryFormValues(entry, defaults));
    // defaults is a new object each render; its fields are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry, defaults.date, defaults.slot, reset]);

  const create = useCreateEntry();
  const replace = useReplaceEntry();
  const remove = useRemoveEntry();
  const busy = create.isPending || replace.isPending || remove.isPending;

  const save = handleSubmit(async (input) => {
    try {
      if (entry) await replace.mutateAsync({ id: entry.id, input });
      else await create.mutateAsync(input);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    }
  });

  const err = formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{entry ? 'Edit meal' : 'Add a meal'}</DialogTitle>
          <DialogDescription>
            A recipe, or a note like “leftovers” or “eating out”.
          </DialogDescription>
        </DialogHeader>

        <form id="entry-form" onSubmit={save} className="grid gap-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Day">
              <Controller
                control={control}
                name="date"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="Day">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {/* Moving an entry from another week keeps its own date selectable. */}
                      {[...new Set([...dates, field.value])].map((d) => (
                        <SelectItem key={d} value={d}>
                          {dayLabel(d)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="Meal">
              <Controller
                control={control}
                name="slot"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full" aria-label="Meal">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEAL_SLOTS.map((s) => (
                        <SelectItem key={s} value={s}>
                          {SLOT_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </div>

          <Controller
            control={control}
            name="mode"
            render={({ field }) => (
              <Tabs value={field.value} onValueChange={field.onChange}>
                <TabsList>
                  <TabsTrigger value="recipe">Recipe</TabsTrigger>
                  <TabsTrigger value="note">Just a note</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
          />

          {mode === 'recipe' ? (
            <>
              <FormField label="Recipe" error={err.recipeId?.message}>
                <Controller
                  control={control}
                  name="recipeId"
                  render={({ field }) => (
                    <RecipeChooser value={field.value} onChange={field.onChange} current={entry} />
                  )}
                />
              </FormField>
              <div className="grid grid-cols-[6rem_1fr] gap-3">
                <FormField label="Servings" htmlFor="servings" error={err.servings?.message}>
                  <Input
                    id="servings"
                    inputMode="numeric"
                    placeholder={String(householdSize)}
                    {...register('servings')}
                  />
                </FormField>
                <FormField label="Note" htmlFor="note" error={err.label?.message}>
                  <Input
                    id="note"
                    placeholder="optional, e.g. double batch"
                    autoComplete="off"
                    {...register('label')}
                  />
                </FormField>
              </div>
              <p className="text-muted-foreground -mt-2 text-xs">
                Leave servings blank to use your household size ({householdSize}).
              </p>
            </>
          ) : (
            <FormField label="Note" htmlFor="label" error={err.label?.message}>
              <Input
                id="label"
                placeholder="Leftovers, eating out…"
                autoComplete="off"
                {...register('label')}
              />
            </FormField>
          )}
        </form>

        <DialogFooter className="sm:justify-between">
          {entry ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() =>
                remove.mutate(entry.id, {
                  onSuccess: () => onOpenChange(false),
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              Remove
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="entry-form" disabled={busy}>
              {busy ? 'Saving…' : entry ? 'Save' : 'Add'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Searchable list of active recipes. Shows an archived recipe only if the entry already has it. */
function RecipeChooser({
  value,
  onChange,
  current,
}: {
  value: string;
  onChange: (id: string) => void;
  current: PlanEntry | undefined;
}) {
  const { data: recipes = [], isPending } = useQuery(recipesQuery());
  const archivedCurrent =
    current?.recipe?.archivedAt && !recipes.some((r) => r.id === current.recipe!.id)
      ? current.recipe
      : null;

  return (
    <Command className="rounded-lg! border">
      <CommandInput placeholder="Search recipes…" />
      <CommandList className="max-h-52">
        <CommandEmpty>{isPending ? 'Loading…' : 'No recipes match.'}</CommandEmpty>
        <CommandGroup>
          {archivedCurrent && (
            <CommandItem
              value={`${archivedCurrent.name} ${archivedCurrent.id}`}
              data-checked={value === archivedCurrent.id}
              onSelect={() => onChange(archivedCurrent.id)}
            >
              {archivedCurrent.name}
              <span className="text-muted-foreground text-xs">archived</span>
            </CommandItem>
          )}
          {recipes.map((r) => (
            <CommandItem
              key={r.id}
              // Name first for search; the id keeps two same-named recipes apart.
              value={`${r.name} ${r.id}`}
              keywords={r.tags}
              data-checked={value === r.id}
              onSelect={() => onChange(r.id)}
            >
              <span className="flex-1 truncate">{r.name}</span>
              <span className="text-muted-foreground text-xs">serves {r.servings}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
