import type { ProjectTemplate } from './template.js';

export const software: ProjectTemplate = {
  types: [
    { name: 'Task', icon: 'task', level: 'standard' },
    { name: 'Bug', icon: 'bug', level: 'standard' },
    { name: 'Epic', icon: 'epic', level: 'epic' },
  ],
  statuses: [
    { name: 'To do', category: 'todo', color: 'st-todo' },
    { name: 'Reopened', category: 'todo', color: 'st-reopened' },
    { name: 'In progress', category: 'in_progress', color: 'st-progress' },
    { name: 'Code review', category: 'in_progress', color: 'st-review' },
    { name: 'Ready for QA', category: 'in_progress', color: 'st-readyqa' },
    { name: 'In QA', category: 'in_progress', color: 'st-inqa' },
    { name: 'Done', category: 'done', color: 'st-done' },
    {
      name: 'Closed',
      category: 'done',
      color: 'st-closed',
      resolutions: ['Duplicate', "Won't do", 'No repro'],
    },
  ],
  transitions: 'any',
};
