import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import type { HistoryChange, HistoryEntry, Status, Via } from '@wilco/contracts';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Face } from '../ui/atoms/face';
import { PRIORITY_NAMES } from '../ui/atoms/priority-label';

const VIA: Record<Via, string> = {
  web: $localize`web`,
  api: $localize`API`,
  mcp: $localize`over MCP`,
  email: $localize`by email`,
  form: $localize`through the form`,
  automation: $localize`automation`,
  import: $localize`imported`,
};

@Component({
  selector: 'app-activity-list',
  imports: [DatePipe, NgTemplateOutlet, Face, StatusGlyph],
  templateUrl: './activity-list.html',
  styles: `
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      gap: var(--space-10);
      padding: var(--space-12) var(--space-16);
    }
    li + li {
      border-top: 1px solid var(--hairline2);
    }
    .body {
      flex: 1;
      min-width: 0;
    }
    .first {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-4) var(--space-6);
    }
    .who,
    .line b {
      font-weight: var(--fw-semibold);
    }
    .via {
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    .client {
      overflow-wrap: anywhere;
    }
    time {
      margin-left: auto;
      color: var(--text3);
    }
    p.line {
      margin: var(--space-4) 0 0;
    }
    app-status-glyph {
      vertical-align: -2px;
    }
    blockquote {
      margin: var(--space-6) 0 0;
      padding: var(--space-8) var(--space-14);
      border-radius: var(--radius-md);
      background: var(--canvas);
    }
  `,
})
export class ActivityList {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  protected readonly system = {
    id: '00000000-0000-0000-0000-000000000000',
    name: $localize`System`,
    image: null,
  };
  protected readonly via = VIA;

  protected color(id: string | null): string {
    return this.statuses().find((status) => status.id === id)?.color ?? 'st-todo';
  }

  protected priority(value: string | null): string {
    return PRIORITY_NAMES[value ?? ''] ?? value ?? '';
  }

  protected rest(changes: HistoryChange[]): HistoryChange[] {
    return changes.slice(1);
  }
}
