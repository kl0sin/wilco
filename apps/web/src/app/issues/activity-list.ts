import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import type { HistoryChange, HistoryEntry, Status, Via } from '@wilco/contracts';
import { StatusGlyph } from '../parts/status-glyph';
import { Face } from '../people/face';

const VIA: Record<Via, string> = {
  web: $localize`web`,
  api: $localize`API`,
  mcp: $localize`over MCP`,
  email: $localize`by email`,
  form: $localize`through the form`,
  automation: $localize`automation`,
  import: $localize`imported`,
};

const PRIORITY: Record<string, string> = {
  highest: $localize`Highest`,
  high: $localize`High`,
  medium: $localize`Medium`,
  low: $localize`Low`,
  lowest: $localize`Lowest`,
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
      gap: 10px;
      padding: 12px 16px;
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
      gap: 4px 6px;
    }
    .who,
    .line b {
      font-weight: 600;
    }
    .via {
      font-size: 12px;
      color: var(--text3);
    }
    time {
      margin-left: auto;
      color: var(--text3);
    }
    p.line {
      margin: 4px 0 0;
    }
    app-status-glyph {
      vertical-align: -2px;
    }
    blockquote {
      margin: 6px 0 0;
      padding: 8px 14px;
      border-radius: 8px;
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
    return PRIORITY[value ?? ''] ?? value ?? '';
  }

  protected rest(changes: HistoryChange[]): HistoryChange[] {
    return changes.slice(1);
  }
}
