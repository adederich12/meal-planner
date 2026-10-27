import { z } from 'zod';
import { SettingsSchema, type Settings } from '@meal-planner/shared';
import { validateWith, wholeNumberText } from './fields';

export const SettingsFormSchema = z
  .object({
    householdSize: wholeNumberText('Enter a whole number').refine((n) => n !== null, 'Required'),
    /** Select value: "0" (Sunday) … "6" (Saturday). */
    weekStartsOn: z.enum(['0', '1', '2', '3', '4', '5', '6']),
  })
  .transform((v) => ({ householdSize: v.householdSize ?? 0, weekStartsOn: Number(v.weekStartsOn) }))
  .transform(validateWith(SettingsSchema));

export type SettingsFormValues = z.input<typeof SettingsFormSchema>;
export type SettingsFormOutput = z.output<typeof SettingsFormSchema>;

export const toSettingsFormValues = (s: Settings): SettingsFormValues => ({
  householdSize: String(s.householdSize),
  weekStartsOn: String(s.weekStartsOn) as SettingsFormValues['weekStartsOn'],
});
