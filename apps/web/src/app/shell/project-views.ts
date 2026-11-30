import type { ProjectView as SavedView, ViewPage } from '@wilco/contracts';
import { viewLink } from '../issues/views.store';
import type { IconName } from '../ui/atoms/icon';

export type ProjectViewId = 'issues' | 'backlog' | 'board' | 'members' | 'settings';
export interface ProjectView {
  id: ProjectViewId;
  label: string;
  icon: IconName;
  link: readonly string[];
  /** How the router's `isActive` matches the link: Settings counts for its sections. */
  paths: 'exact' | 'subset';
}

/** Issues, Backlog, Board, Members, Settings of `key`, in sidebar order, with the sidebar's labels, icons and router links. Which one is current is each caller's own rule. */
export function projectViews(key: string): readonly ProjectView[] {
  return [
    {
      id: 'issues',
      label: $localize`Issues`,
      icon: 'issues',
      link: ['/projects', key],
      paths: 'exact',
    },
    {
      id: 'backlog',
      label: $localize`Backlog`,
      icon: 'tray',
      link: ['/projects', key, 'backlog'],
      paths: 'exact',
    },
    {
      id: 'board',
      label: $localize`Board`,
      icon: 'board',
      link: ['/projects', key, 'board'],
      paths: 'exact',
    },
    {
      id: 'members',
      label: $localize`Members`,
      icon: 'members',
      link: ['/projects', key, 'members'],
      paths: 'exact',
    },
    {
      id: 'settings',
      label: $localize`Settings`,
      icon: 'settings',
      link: ['/projects', key, 'settings'],
      paths: 'subset',
    },
  ];
}

/** The glyph of a saved view: the page it opens. */
export const VIEW_ICONS: Record<ViewPage, IconName> = {
  issues: 'issues',
  backlog: 'tray',
  board: 'board',
  ideas: 'idea',
};

export interface SavedViewRow {
  id: `view:${string}`;
  view: SavedView;
  label: string;
  icon: IconName;
  link: readonly string[];
  queryParams: Record<string, string | string[]>;
}

/** A project's saved views as rows, in their order (design 2026-11-30-wilco-views): the sidebar and the command menu read the same list. */
export function savedViews(key: string, views: readonly SavedView[]): readonly SavedViewRow[] {
  return views.map((view) => {
    const { commands, queryParams } = viewLink(key, view);
    return {
      id: `view:${view.id}`,
      view,
      label: view.name,
      icon: VIEW_ICONS[view.page],
      link: commands,
      queryParams,
    };
  });
}
