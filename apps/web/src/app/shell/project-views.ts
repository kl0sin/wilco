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
