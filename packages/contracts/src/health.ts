import * as z from 'zod/mini';

export const readinessSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  database: z.enum(['up', 'down']),
  migrations: z.enum(['current', 'pending', 'unknown']),
});

export type Readiness = z.infer<typeof readinessSchema>;
