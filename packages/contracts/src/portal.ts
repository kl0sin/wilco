import * as z from 'zod/mini';

// The support portal's contracts (Customer Service design, "The portal API"): a customer's answers are built from these alone, never from the team's.

// The page a sign-in link opens posts its token here; the session starts only on that click (design, "Sign-in for customers"). `next` is a page of the portal to open afterwards.
export const portalSignInSchema = z.object({
  token: z.string().check(z.minLength(1), z.maxLength(200)),
  next: z.optional(z.string().check(z.maxLength(2000))),
});
export type PortalSignIn = z.infer<typeof portalSignInSchema>;

export const portalSignedInSchema = z.object({ next: z.string() });
export type PortalSignedIn = z.infer<typeof portalSignedInSchema>;

// What the sign-in pages show before anyone is signed in.
export const portalHelloSchema = z.object({ organisation: z.string() });
export type PortalHello = z.infer<typeof portalHelloSchema>;
