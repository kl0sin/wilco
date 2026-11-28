import type { StatusCategory } from '@wilco/contracts';

// A built-in project template. Positions are the array indexes. `color` is the name of a palette token, never a colour value. `'any'` lets every status be reached from every other.
export type ProjectTemplate = {
  types: readonly {
    name: string;
    icon: 'task' | 'bug' | 'epic' | 'idea';
    level: 'epic' | 'standard';
  }[];
  statuses: readonly {
    name: string;
    category: StatusCategory;
    color: string;
    resolutions?: readonly string[];
  }[];
  transitions: 'any';
};
