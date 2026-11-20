import type { TemplateName } from '@wilco/contracts';
import { simple } from './simple.js';
import { software } from './software.js';
import type { ProjectTemplate } from './template.js';

export type { ProjectTemplate } from './template.js';

export const TEMPLATES: Record<TemplateName, ProjectTemplate> = { software, simple };
