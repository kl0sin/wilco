import type { TemplateName } from '@wilco/contracts';
import { ideas } from './ideas.js';
import { simple } from './simple.js';
import { software } from './software.js';
import type { ProjectTemplate } from './template.js';

export type { ProjectTemplate } from './template.js';
export { IDEA_FIELDS, ideasDefaultView, type TemplateField } from './ideas.js';

export const TEMPLATES: Record<TemplateName, ProjectTemplate> = { software, simple, ideas };
