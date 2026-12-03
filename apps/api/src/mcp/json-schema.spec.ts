import { storable } from '@wilco/contracts';
import * as z from 'zod/mini';
import { withJsonSchema } from './json-schema.js';

it('describes a contract schema as JSON Schema, and still validates and transforms with it', () => {
  const schema = withJsonSchema(
    z.strictObject({
      key: z.string().check(z.trim(), z.toUpperCase(), z.regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/)),
    }),
  );
  expect(schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })).toMatchObject({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { key: { type: 'string', pattern: '^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$' } },
    required: ['key'],
    additionalProperties: false,
  });
  expect(schema['~standard'].validate({ key: ' flt-1 ' })).toEqual({ value: { key: 'FLT-1' } });
  expect(z.safeParse(schema, { key: 'FLT-1', extra: 1 }).success).toBe(false);
});

it('leaves the Unicode-only pattern of storable() out of tools/list, and still refuses a NUL', () => {
  const schema = withJsonSchema(z.strictObject({ title: z.string().check(storable()) }));
  const json = schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' }) as {
    properties: { title: Record<string, unknown> };
  };
  expect(json.properties.title).toEqual({ type: 'string' });
  expect(z.safeParse(schema, { title: 'a\u0000b' }).success).toBe(false);
});

it('leaves every pattern out of an output schema, keeping its formats', () => {
  const schema = withJsonSchema(
    z.object({ id: z.uuid(), at: z.iso.datetime(), key: z.string().check(z.regex(/^A$/)) }),
  );
  const json = JSON.stringify(schema['~standard'].jsonSchema.output({ target: 'draft-2020-12' }));
  expect(json).not.toContain('"pattern"');
  expect(json).toContain('"format":"uuid"');
  expect(
    JSON.stringify(schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })),
  ).toContain('"pattern"');
});
