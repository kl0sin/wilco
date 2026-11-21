import type { BadRequestException, HttpException } from '@nestjs/common';
import { changeRoleSchema } from '@wilco/contracts';
import * as z from 'zod';
import { uuidParam, ZodPipe } from './zod.pipe.js';

it('lower-cases a path id, so a service compares it with the ids the database and the bodies give', () => {
  expect(uuidParam.transform('019AA0C0-0000-7000-8000-00000000000A')).toBe(
    '019aa0c0-0000-7000-8000-00000000000a',
  );
});

it('parses with classic and with mini schemas', () => {
  expect(new ZodPipe(z.uuid()).transform('019aa0c0-0000-7000-8000-000000000001')).toBe(
    '019aa0c0-0000-7000-8000-000000000001',
  );
  expect(new ZodPipe(changeRoleSchema).transform({ role: 'Admin' })).toEqual({ role: 'Admin' });
});

it('answers 400 naming the field, never its value', () => {
  let thrown: unknown;
  try {
    new ZodPipe(changeRoleSchema).transform({ role: 'Boss' });
  } catch (error) {
    thrown = error;
  }
  const body = (thrown as BadRequestException).getResponse();
  expect(body).toMatchObject({ statusCode: 400, code: 'invalid_request' });
  expect(JSON.stringify(body)).toContain('role');
  expect(JSON.stringify(body)).not.toContain('Boss');
});

const body = { type: 'body' } as const;
const project = z.strictObject({
  key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  name: z.string().trim().min(1),
  labels: z.array(z.string().min(1)).optional(),
});
const thrown = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return (error as HttpException).getResponse();
  }
  return undefined;
};

it('answers a body that does not fit with 422 and one code word per field, never a value', () => {
  const answer = thrown(() =>
    new ZodPipe(project).transform(
      { key: 'flt', name: '  ', labels: ['auth', ''], colour: 'red' },
      body,
    ),
  );
  expect(answer).toEqual({
    statusCode: 422,
    code: 'validation_failed',
    message: 'Some fields are not valid.',
    fields: {
      key: 'invalid_format',
      name: 'too_small',
      'labels.1': 'too_small',
      colour: 'unrecognized_keys',
    },
  });
  expect(JSON.stringify(answer)).not.toMatch(/flt|red/);
});

it('reports an unknown key that is named like an Object member', () => {
  const answer = thrown(() =>
    new ZodPipe(project).transform(
      JSON.parse('{"constructor":1,"__proto__":2,"toString":3}'),
      body,
    ),
  ) as { fields: Record<string, string> };
  expect(Object.keys(answer.fields).sort()).toEqual(
    ['__proto__', 'constructor', 'toString', 'key', 'name'].sort(),
  );
  expect(JSON.stringify(answer.fields)).toContain('"__proto__":"unrecognized_keys"');
});

it('takes a body that fits, from a classic and from a mini schema', () => {
  expect(new ZodPipe(project).transform({ key: 'FLT', name: ' Fleet ' }, body)).toEqual({
    key: 'FLT',
    name: 'Fleet',
  });
  expect(new ZodPipe(changeRoleSchema).transform({ role: 'Admin' }, body)).toEqual({
    role: 'Admin',
  });
});

it('names a body that is no object at all', () => {
  expect(thrown(() => new ZodPipe(project).transform(undefined, body))).toMatchObject({
    statusCode: 422,
    code: 'validation_failed',
    fields: { _: 'invalid_type' },
  });
});

it('keeps 400 for a path or query value', () => {
  for (const metadata of [{ type: 'param' } as const, { type: 'query' } as const, undefined]) {
    expect(thrown(() => new ZodPipe(z.uuid()).transform('not-a-uuid', metadata))).toMatchObject({
      statusCode: 400,
      code: 'invalid_request',
    });
  }
});
