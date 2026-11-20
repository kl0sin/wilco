import * as z from 'zod/mini';

export const organisationRoleSchema = z.enum(['Owner', 'Admin', 'Member']);
export type OrganisationRole = z.infer<typeof organisationRoleSchema>;

export const authMethodsSchema = z.object({ google: z.boolean(), dev: z.boolean() });
export type AuthMethods = z.infer<typeof authMethodsSchema>;

export const personSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  image: z.nullable(z.string()),
  avatar: z.nullable(z.string()),
});
export type Person = z.infer<typeof personSchema>;

export const abilityRuleSchema = z.object({
  action: z.union([z.string(), z.array(z.string())]),
  subject: z.union([z.string(), z.array(z.string())]),
  conditions: z.optional(z.record(z.string(), z.unknown())),
  inverted: z.optional(z.boolean()),
  reason: z.optional(z.string()),
});
export type AbilityRule = z.infer<typeof abilityRuleSchema>;

export const meSchema = z.object({
  user: personSchema,
  organisationRole: organisationRoleSchema,
  rules: z.array(abilityRuleSchema),
});
export type Me = z.infer<typeof meSchema>;
