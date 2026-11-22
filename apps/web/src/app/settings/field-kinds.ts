import { CUSTOM_FIELD_TYPES, type CustomFieldType } from '@wilco/contracts';

/** A custom field's type in words, as every settings screen names it (settings-fields, settings-org-fields). */
export const FIELD_KINDS: Readonly<Record<CustomFieldType, string>> = {
  text: $localize`Text`,
  number: $localize`Number`,
  date: $localize`Date`,
  checkbox: $localize`Checkbox`,
  select: $localize`Select`,
  multi_select: $localize`Multi-select`,
  user: $localize`Person`,
};

/** The seven types in the order the type select offers them. */
export const FIELD_KIND_OPTIONS = CUSTOM_FIELD_TYPES.map((value) => ({
  value,
  label: FIELD_KINDS[value],
}));

/** The types whose values are chosen from options. */
export const hasOptions = (type: CustomFieldType): boolean =>
  type === 'select' || type === 'multi_select';
