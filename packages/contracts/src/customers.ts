import * as z from 'zod/mini';
import { personRefSchema } from './access.js';

// Organisation › Customers (Customer Service design, "Who manages what"): customer companies and their people, apart from People. Kept by the organisation's Owners and Admins.

const nameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));
const shortNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(24));
// A company's email domain, lower-case, without `@` (the prototype's Customers screens).
const domainSchema = z
  .string()
  .check(
    z.trim(),
    z.toLowerCase(),
    z.minLength(1),
    z.maxLength(253),
    z.regex(/^[^@\s]+\.[^@\s]+$/),
  );

const companyShape = {
  id: z.uuid(),
  name: z.string(),
  shortName: z.nullable(z.string()),
  domain: z.nullable(z.string()),
  archivedAt: z.nullable(z.iso.datetime()),
  lastRequestAt: z.nullable(z.iso.datetime()),
  projects: z.array(z.object({ key: z.string(), name: z.string() })),
};

// A company in the list: a few of its people by name and face (never a count of them).
export const customerCompanySchema = z.object({
  ...companyShape,
  people: z.array(personRefSchema).check(z.maxLength(5)),
});
export type CustomerCompany = z.infer<typeof customerCompanySchema>;

export const customerCompanyListSchema = z.object({
  companies: z.array(customerCompanySchema),
  // Whether the install can send mail, and whether some mail could not be sent lately.
  mail: z.object({ ready: z.boolean(), failing: z.boolean() }),
});
export type CustomerCompanyList = z.infer<typeof customerCompanyListSchema>;

export const customerPersonSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  image: z.nullable(z.string()),
  disabledAt: z.nullable(z.iso.datetime()),
  addedAt: z.iso.datetime(),
  lastSeenAt: z.nullable(z.iso.datetime()),
});
export type CustomerPerson = z.infer<typeof customerPersonSchema>;

// A company's page: every person of it.
export const customerCompanyDetailSchema = z.object({
  ...companyShape,
  people: z.array(customerPersonSchema),
});
export type CustomerCompanyDetail = z.infer<typeof customerCompanyDetailSchema>;

export const createCustomerCompanySchema = z.strictObject({
  name: nameSchema,
  shortName: z.optional(shortNameSchema),
  domain: z.optional(domainSchema),
});
export type CreateCustomerCompany = z.infer<typeof createCustomerCompanySchema>;

// `null` clears the short name or the domain.
export const updateCustomerCompanySchema = z.strictObject({
  name: z.optional(nameSchema),
  shortName: z.optional(z.nullable(shortNameSchema)),
  domain: z.optional(z.nullable(domainSchema)),
});
export type UpdateCustomerCompany = z.infer<typeof updateCustomerCompanySchema>;

export const addCustomerPersonSchema = z.strictObject({
  email: z.email().check(z.maxLength(254)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
});
export type AddCustomerPerson = z.infer<typeof addCustomerPersonSchema>;
