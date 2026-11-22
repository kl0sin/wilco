import { Injectable } from '@angular/core';
import { readinessSchema, type Readiness } from '@wilco/contracts/health';

const TIMEOUT_MS = 5000;

@Injectable({ providedIn: 'root' })
export class ReadinessClient {
  /** The API's readiness, from a 200 or a 503 alike; null when the API cannot be reached or answers something else. */
  async get(): Promise<Readiness | null> {
    try {
      const response = await fetch('/readyz', { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const parsed = readinessSchema.safeParse(await response.json());
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
