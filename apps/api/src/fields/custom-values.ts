import type {
  CustomField,
  CustomFieldType,
  CustomValue,
  FieldOption,
  ProjectField,
} from '@wilco/contracts';
import { apiError } from '../http/api-error.js';

type Field = Pick<ProjectField, 'type' | 'options'>;
export type ValueCheck =
  { ok: true; value: CustomValue | null } | { ok: false; code: 'invalid_value' };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ok = (value: CustomValue | null): ValueCheck => ({ ok: true, value });
const bad: ValueCheck = { ok: false, code: 'invalid_value' };

// A field read from its row; fields/ owns the definitions, projects/ reads them through these two.
export type CustomFieldRow = {
  id: string;
  name: string;
  type: string;
  options: unknown;
  version: number;
  retired_at: Date | null;
};
export const toCustomField = (row: CustomFieldRow): CustomField => ({
  id: row.id,
  name: row.name,
  type: row.type as CustomFieldType,
  options: row.options as FieldOption[], // written only by CustomFieldService, in this shape
  version: row.version,
  retiredAt: row.retired_at?.toISOString() ?? null,
});
export const fieldNotFound = () => apiError(404, 'field_not_found', 'Field not found');

export const isEmpty = (value: CustomValue | null | undefined): boolean =>
  value === null ||
  value === undefined ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

export function lowerIds(type: CustomFieldType, value: CustomValue | null): CustomValue | null {
  if ((type === 'select' || type === 'user') && typeof value === 'string')
    return value.toLowerCase();
  if (type === 'multi_select' && Array.isArray(value)) return value.map((id) => id.toLowerCase());
  return value;
}

// The rules of decision 21; an empty value clears. The caller has already lower-cased ids and compared with the stored value: a value it did not change never comes here. An option id the issue already holds passes even when retired (a multi-select keeps a retired option beside a new one; spec 5: a retired option is never dropped as a side effect).
export function checkValue(
  field: Field,
  sent: CustomValue | null,
  stored: CustomValue | null = null,
): ValueCheck {
  if (isEmpty(sent)) return ok(null); // null, '' and [] clear whatever the type (decision 22)
  const held = Array.isArray(stored) ? stored : typeof stored === 'string' ? [stored] : [];
  const active = new Set([
    ...field.options.filter((o) => !o.retired).map((o) => o.id),
    ...held.filter((id) => field.options.some((o) => o.id === id)),
  ]);
  switch (field.type) {
    case 'text': {
      if (typeof sent !== 'string') return bad;
      const text = sent.trim();
      return text === '' ? ok(null) : text.length <= 2000 ? ok(text) : bad;
    }
    case 'number':
      return typeof sent === 'number' && Number.isFinite(sent) && Math.abs(sent) <= 1e15
        ? ok(sent)
        : bad;
    case 'date': {
      const parts = typeof sent === 'string' ? DATE.exec(sent) : null;
      if (!parts) return bad;
      const [, y, m, d] = parts.map(Number) as [number, number, number, number];
      // setUTCFullYear, not Date.UTC: Date.UTC reads the years 0 to 99 as 1900 to 1999.
      const date = new Date(0);
      date.setUTCFullYear(y, m - 1, d);
      return y >= 1 &&
        date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d
        ? ok(sent)
        : bad;
    }
    case 'checkbox':
      return typeof sent === 'boolean' ? ok(sent) : bad;
    case 'select':
      return typeof sent === 'string' && active.has(sent.toLowerCase())
        ? ok(sent.toLowerCase())
        : bad;
    case 'multi_select': {
      if (!Array.isArray(sent)) return bad;
      if (sent.length === 0) return ok(null);
      const ids = sent.map((id) => id.toLowerCase());
      return ids.length <= 20 &&
        new Set(ids).size === ids.length &&
        ids.every((id) => active.has(id))
        ? ok(ids)
        : bad;
    }
    case 'user':
      return typeof sent === 'string' && UUID.test(sent) ? ok(sent.toLowerCase()) : bad;
  }
}

// What history freezes for a value (decision 23).
export function displayOf(field: Field, value: CustomValue | null | undefined): string | null {
  if (isEmpty(value) || value === undefined || value === null) return null;
  const label = (id: string) => field.options.find((o) => o.id === id)?.label ?? id;
  switch (field.type) {
    case 'select':
      return typeof value === 'string' ? label(value) : null;
    case 'multi_select':
      return Array.isArray(value) ? value.map(label).join(', ') : null;
    case 'checkbox':
    case 'user':
      return null;
    default:
      return String(value);
  }
}

export const sameValue = (
  a: CustomValue | null | undefined,
  b: CustomValue | null | undefined,
): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
