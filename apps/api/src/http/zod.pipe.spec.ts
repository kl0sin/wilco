import type { BadRequestException } from '@nestjs/common';
import { changeRoleSchema } from '@wilco/contracts';
import * as z from 'zod';
import { ZodPipe } from './zod.pipe.js';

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
