import * as z from 'zod/mini';
import { personRefSchema } from './access.js';

// `GET /api/v1/live/presence/:key` (live updates design, "Presence"): who else has the issue open now, by first arrival, never the reader.
export const presenceSchema = z.object({ people: z.array(personRefSchema) });
export type Presence = z.infer<typeof presenceSchema>;
