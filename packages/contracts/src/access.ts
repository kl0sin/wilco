import * as z from 'zod/mini';

export const organisationRoleSchema = z.enum(['Owner', 'Admin', 'Member']);
export type OrganisationRole = z.infer<typeof organisationRoleSchema>;
