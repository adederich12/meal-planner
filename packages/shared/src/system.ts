import { z } from 'zod';

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  /** Optional features that depend on configuration (an API key) or the server's OS (macOS). */
  features: z.object({ recipeImport: z.boolean(), reminders: z.boolean() }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
