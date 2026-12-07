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

// A person as other records show them: no email.
export const personRefSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  image: z.nullable(z.string()),
});
export type PersonRef = z.infer<typeof personRefSchema>;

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
  // The organisation's Ideas board when the caller reads it (a token limited away from it does not), so the shell finds it without another read; whether the caller is on it (as `GET /ideas`' `you.onBoard`) and whether it is archived, so the list draws its form before the board arrives.
  ideasBoard: z.nullable(
    z.object({ key: z.string(), onBoard: z.boolean(), archived: z.boolean() }),
  ),
  // Every Ideas the caller reads, the organisation's first, then each project's own by its project's name (Ideas per project design, "The API"): `parentKey` is the project an Ideas belongs to (null for the organisation's), `name` the name it is shown by (a project's Ideas carries its project's). Archived ones too, as `ideasBoard`. No count.
  ideasBoards: z.array(
    z.object({
      key: z.string(),
      parentKey: z.nullable(z.string()),
      name: z.string(),
      onBoard: z.boolean(),
      archived: z.boolean(),
    }),
  ),
  // Whether pictures from any https host may load (the install's WILCO_REMOTE_IMAGES); absent is no, and the web draws such a picture as a link.
  remoteImages: z.optional(z.boolean()),
});
export type IdeasPlace = Me['ideasBoards'][number];
export type Me = z.infer<typeof meSchema>;

// `email` only for an organisation Owner or Admin (decision 35); `personSchema` keeps it required for /me.
export const userListItemSchema = z.extend(z.omit(personSchema, { email: true }), {
  email: z.optional(z.email()),
  organisationRole: organisationRoleSchema,
  disabledAt: z.nullable(z.iso.datetime()),
});
export type UserListItem = z.infer<typeof userListItemSchema>;
export const userListSchema = z.array(userListItemSchema);

export const changeRoleSchema = z.object({ role: organisationRoleSchema });
export type ChangeRole = z.infer<typeof changeRoleSchema>;
