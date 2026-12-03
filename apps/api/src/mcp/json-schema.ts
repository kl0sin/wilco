import type { StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import * as z from 'zod';
import type * as zm from 'zod/mini';

// A pattern with \p{…} (storable()'s) is read only by Unicode-mode regex engines: elsewhere it refuses ordinary text or does not compile. The server validates with zod anyway, so it is left out of tools/list; key patterns stay.
const dropUnicodeOnly = (ctx: { jsonSchema: Record<string, unknown> }) => {
  const pattern = ctx.jsonSchema['pattern'];
  if (typeof pattern === 'string' && pattern.includes('\\p{')) delete ctx.jsonSchema['pattern'];
};

// An output schema describes what wilco answers, so its patterns tell the model nothing: a uuid's or a time's runs to 166 and 271 characters, a third of tools/list (MCP connect, delivery A1). Its formats stay.
const dropPattern = (ctx: { jsonSchema: Record<string, unknown> }) => {
  delete ctx.jsonSchema['pattern'];
};

// The SDK lists a tool's schemas from `~standard.jsonSchema`, which classic zod has and `zod/mini` lacks. This adds it to a contract schema, so one schema validates a call and describes it in tools/list. Transforms (trim, upper case) apply when a call is parsed and do not show in the JSON Schema. The SDK's `target` option is ignored: the output is always draft 2020-12, which the SDK 2.4.0 accepts.
export function withJsonSchema<S extends zm.ZodMiniType>(
  schema: S,
): S & StandardSchemaWithJSON<zm.input<S>, zm.output<S>> {
  const jsonSchema = (io: 'input' | 'output') => () =>
    z.toJSONSchema(schema, {
      io,
      target: 'draft-2020-12',
      override: io === 'output' ? dropPattern : dropUnicodeOnly,
    }) as Record<string, unknown>;
  return Object.assign(Object.create(schema) as S, {
    '~standard': {
      ...schema['~standard'],
      jsonSchema: { input: jsonSchema('input'), output: jsonSchema('output') },
    },
  }) as S & StandardSchemaWithJSON<zm.input<S>, zm.output<S>>;
}
