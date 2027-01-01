import * as z from 'zod/mini';

export const organisationRoleSchema = z.enum(['Owner', 'Admin', 'Member']);
export type OrganisationRole = z.infer<typeof organisationRoleSchema>;

export const authMethodsSchema = z.object({
  google: z.boolean(),
  email: z.boolean(),
  dev: z.boolean(),
});
export type AuthMethods = z.infer<typeof authMethodsSchema>;

// The click on a team member's emailed link (email sign-in design, "The link"). `name`: a new person's, who is asked for it there. `as`: the address the page shows, refused when it is not the link's.
export const linkSignInSchema = z.object({
  token: z.string().check(z.minLength(1), z.maxLength(200)),
  as: z.optional(z.string().check(z.maxLength(400))),
  name: z.optional(z.string().check(z.maxLength(100))),
});
export type LinkSignIn = z.infer<typeof linkSignInSchema>;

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
  // Whether one of the caller's own assistants has ever connected: a sign-in finished through OAuth, or a token of theirs was used, revoked or expired since or not (connect and people design). Until then the sidebar's Connect row stands out; absent is yes, so it never stands out by mistake.
  assistantConnected: z.optional(z.boolean()),
});
export type IdeasPlace = Me['ideasBoards'][number];
export type Me = z.infer<typeof meSchema>;

// The assistant a person connected most recently (connect and people design), by the name the server works out: the name its MCP client last gave itself as people know it (`clientDisplayName`), else the name a sign-in's client registered under without the " (wilco)" Claude Code adds, else null ("An assistant"). Never the token's own name: its owner may write anything into it, and it is never sent to anyone else.
export const personAssistantSchema = z.object({
  name: z.nullable(z.string()),
});

// The names MCP clients give themselves (clientInfo.name), as people know them. Codex has sent both; `wilco-cli` is wilco's own command (packages/cli).
const KNOWN: Record<string, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  'codex-mcp-client': 'Codex',
  'wilco-cli': 'wilco CLI',
};

/** The name a token's last client gave itself, as people know it; one wilco does not know is shown as sent. Claude Desktop's add-on passes its sessions through mcp-remote, which adds " (via mcp-remote 0.16.7)": Desktop's chat calls itself "claude-ai" there, and its agent "local-agent-mode-<server>" with or without it. */
export function clientDisplayName(sent: string): string {
  const bridged = /^(.+) \(via mcp-remote [^)]*\)$/.exec(sent)?.[1];
  const name = bridged ?? sent;
  if (name.startsWith('local-agent-mode-') || bridged === 'claude-ai') return 'Claude Desktop';
  return Object.hasOwn(KNOWN, name) ? (KNOWN[name] ?? sent) : sent;
}

/** The name a sign-in's client registered under, without the " (wilco)" Claude Code adds to it; null when it leaves nothing. */
export const registeredName = (registered: string | null): string | null =>
  registered?.replace(/\s*\(wilco\)$/i, '') || null;
export type PersonAssistant = z.infer<typeof personAssistantSchema>;

// `email`, `lastSeenAt`, `assistant`, `projects` and `joinedAt` only for an organisation Owner or Admin (decision 35; connect and people design): absent for a Member, null when there is none. `personSchema` keeps `email` required for /me.
export const userListItemSchema = z.extend(z.omit(personSchema, { email: true }), {
  email: z.optional(z.email()),
  organisationRole: organisationRoleSchema,
  disabledAt: z.nullable(z.iso.datetime()),
  // When the person last used wilco in a browser, to the hour; null when never.
  lastSeenAt: z.optional(z.nullable(z.iso.datetime())),
  assistant: z.optional(z.nullable(personAssistantSchema)),
  // Up to three keys of the projects the person was added to (archived ones and Ideas boards left out), where they were active last first; `moreProjects` says whether there are others, never how many. Every one, with the role there, from GET /users/:id/projects.
  projects: z.optional(z.array(z.string()).check(z.maxLength(3))),
  moreProjects: z.optional(z.boolean()),
  // When the person first signed in.
  joinedAt: z.optional(z.iso.datetime()),
});
export type UserListItem = z.infer<typeof userListItemSchema>;
export const userListSchema = z.array(userListItemSchema);

export const changeRoleSchema = z.object({ role: organisationRoleSchema });
export type ChangeRole = z.infer<typeof changeRoleSchema>;

// Invitations by address (sign-in invitations design, "API"): Owners and Admins only. The address as typed, at most as long as an address can be.
export const createInvitationSchema = z.object({
  email: z.email().check(z.maxLength(254)),
  role: organisationRoleSchema,
});
export type CreateInvitation = z.infer<typeof createInvitationSchema>;
// An open invitation; `invitedBy` is the inviter's name.
export const invitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: organisationRoleSchema,
  createdAt: z.iso.datetime(),
  invitedBy: z.string(),
});
export type Invitation = z.infer<typeof invitationSchema>;
// The open invitations, oldest first, and the allowed domains People's lead sentence names.
export const invitationListSchema = z.object({
  invitations: z.array(invitationSchema),
  domains: z.array(z.string()),
  // Whether an invitation is mailed (EMAIL_SIGN_IN): People words its Invite line by it.
  mail: z.boolean(),
});
export type InvitationList = z.infer<typeof invitationListSchema>;
