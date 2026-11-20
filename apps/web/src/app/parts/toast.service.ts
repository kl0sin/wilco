import { Injectable, signal } from '@angular/core';

/** One error message at a time; a new one replaces the last. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly shown = signal<string | null>(null);
  readonly message = this.shown.asReadonly();

  show(message: string): void {
    this.shown.set(message);
  }

  dismiss(): void {
    this.shown.set(null);
  }
}
