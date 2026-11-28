import type {
  BoardView,
  CustomFieldType,
  FieldRole,
  HorizonRole,
  StatusColour,
} from '@wilco/contracts';
import type { ProjectTemplate } from './template.js';

// The Ideas board's template (Ideas design, "Stages and their plain names", "The idea's own fields"): one type, five stages, any move. Type imports only: scripts/templates.test.mjs loads this file with Node.
export const ideas: ProjectTemplate = {
  types: [{ name: 'Idea', icon: 'idea', level: 'standard' }],
  statuses: [
    { name: 'New, waiting to be looked at', category: 'todo', color: 'st-todo' },
    { name: 'Being worked out', category: 'todo', color: 'st-review' },
    { name: 'Being built', category: 'in_progress', color: 'st-progress' },
    { name: 'Shipped', category: 'done', color: 'st-done' },
    { name: 'Not doing', category: 'done', color: 'st-closed' },
  ],
  transitions: 'any',
};

// One of the eleven fields the template makes as organisation fields and switches on in Ideas for the type Idea, with what it is for; an option's role only on Horizon's.
export type TemplateField = {
  role: FieldRole;
  name: string;
  type: CustomFieldType;
  look?: 'scale';
  options?: readonly { label: string; color: StatusColour; role?: HorizonRole }[];
};

const plain = (labels: readonly string[]) =>
  labels.map((label) => ({ label, color: 'st-todo' as const }));
const SCALE = plain(['very low', 'low', 'medium', 'high', 'very high']);

// In the organisation's order, which is the rail's order too. The options of Area and Customer segments are a start the board changes.
export const IDEA_FIELDS: readonly TemplateField[] = [
  {
    role: 'horizon',
    name: 'Horizon',
    type: 'select',
    options: [
      { label: 'Now', color: 'st-progress', role: 'now' },
      { label: 'Next', color: 'st-review', role: 'next' },
      { label: 'Later', color: 'st-todo', role: 'later' },
    ],
  },
  { role: 'impact', name: 'Impact', type: 'select', look: 'scale', options: SCALE },
  { role: 'effort', name: 'Effort', type: 'select', look: 'scale', options: SCALE },
  {
    role: 'category',
    name: 'Category',
    type: 'select',
    options: plain(['Quick win', 'New feature', 'Large bet', 'Unblocks the team']),
  },
  {
    role: 'confidence',
    name: 'Confidence',
    type: 'select',
    options: plain(['Low', 'Medium', 'High']),
  },
  {
    role: 'area',
    name: 'Area',
    type: 'select',
    options: plain(['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot']),
  },
  {
    role: 'segments',
    name: 'Customer segments',
    type: 'multi_select',
    options: plain(['Parcel carriers', 'Grocery', 'Retail', 'Pharma']),
  },
  { role: 'customers', name: 'Customers', type: 'multi_select' },
  { role: 'goal', name: 'Goal', type: 'text' },
  { role: 'start', name: 'Start', type: 'date' },
  { role: 'target', name: 'Target', type: 'date' },
];

// The board's default view, its fields named by role until their ids exist: Health, Latest update, Delivery, Impact, Effort, Horizon, Owner; grouped by Horizon; our order.
export function ideasDefaultView(idOf: (role: FieldRole) => string): BoardView {
  const field = (role: FieldRole) => `field:${idOf(role)}` as const;
  return {
    columns: [
      'health',
      'update',
      'delivery',
      field('impact'),
      field('effort'),
      field('horizon'),
      'owner',
    ],
    group: field('horizon'),
    sort: 'rank',
  };
}
