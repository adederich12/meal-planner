import { zodResolver } from '@hookform/resolvers/zod';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { WEEKDAY_NAMES } from '@meal-planner/shared';
import { FormField } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  SettingsFormSchema,
  toSettingsFormValues,
  type SettingsFormOutput,
  type SettingsFormValues,
} from '@/forms/settings-form';
import { settingsQuery, useSaveSettings } from '@/queries/plan.queries';

export const Route = createFileRoute('/settings')({
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery()),
  component: SettingsPage,
});

function SettingsPage() {
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const save = useSaveSettings();
  const { register, control, handleSubmit, reset, formState } = useForm<
    SettingsFormValues,
    unknown,
    SettingsFormOutput
  >({
    resolver: zodResolver(SettingsFormSchema),
    defaultValues: toSettingsFormValues(settings),
  });

  const onSubmit = handleSubmit((input) =>
    save.mutate(input, {
      onSuccess: (saved) => {
        reset(toSettingsFormValues(saved));
        toast.success('Settings saved');
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  return (
    <div className="max-w-xl">
      <PageHeader title="Settings">For the whole household.</PageHeader>
      <Card>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-5" noValidate>
            <FormField
              label="Household size"
              htmlFor="household"
              error={formState.errors.householdSize?.message}
              hint="Default servings for planned meals and imported recipe cards."
            >
              <Input
                id="household"
                inputMode="numeric"
                className="w-24"
                {...register('householdSize')}
              />
            </FormField>
            <FormField label="Week starts on" hint="The first day shown in the planner.">
              <Controller
                control={control}
                name="weekStartsOn"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-44" aria-label="Week starts on">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WEEKDAY_NAMES.map((name, i) => (
                        <SelectItem key={name} value={String(i)}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <Button
              type="submit"
              className="justify-self-start"
              disabled={save.isPending || !formState.isDirty}
            >
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
