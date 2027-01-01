// Only Google's hosted-domain claim counts: an address that merely ends with an allowed domain proves nothing. The claim must be plain ASCII before it is lower-cased, because some other characters lower-case to ASCII letters (the Kelvin sign becomes `k`).
export function hostedDomainAllowed(
  profile: Record<string, unknown> | undefined,
  allowed: readonly string[],
): boolean {
  const hd = profile?.hd;
  if (typeof hd !== 'string' || !/^[A-Za-z0-9.-]+$/.test(hd)) return false;
  return allowed.some((domain) => domain.toLowerCase() === hd.toLowerCase());
}

// The key an address is matched on (invitations, OWNER_EMAIL), never the typed text: trimmed and lower-cased, plain ASCII only for the reason above (anything else matches nothing). Google treats dots before the @ of a Gmail address as absent and googlemail.com as gmail.com, so both are folded there; nothing else is stripped.
export function addressKey(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf('@');
  if (!/^[\x21-\x7e]+$/.test(trimmed) || at <= 0) return null;
  const lower = trimmed.toLowerCase();
  const domain = lower.slice(at + 1);
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') return lower;
  return `${lower.slice(0, at).replaceAll('.', '')}@gmail.com`;
}

// An address key without its +tag: many mail servers deliver `tom+1@` to `tom@`, so the two may be one mailbox. Only for what an emailed link may not do twice (its limits, and the domain rule below); an invitation and OWNER_EMAIL still match the whole key. Other aliases of one mailbox cannot be told from the address.
export const untagged = (key: string): string => key.replace(/^([^+@]+)\+.*@/, '$1@');

// Whether an address is the one OWNER_EMAIL names.
export function isOwnerEmail(email: string, ownerEmail: string): boolean {
  const key = addressKey(email);
  return key !== null && key === addressKey(ownerEmail);
}

// How a person was let in at a Google or development sign-in (sign-in invitations design, "Who gets in").
export type Admission = 'domain' | 'invited' | 'joined' | 'owner';

export interface AdmissionInput {
  hd: unknown; // Google's hosted-domain claim, as sent
  emailVerified: boolean;
  email: string;
  bound: boolean; // has an organisation binding
  disabled: boolean;
  openInvitation: boolean; // an open invitation matches the address key
  acceptedInvitation: boolean; // the person joined by an invitation
  storedUntagged?: boolean; // by an emailed link only: nobody is stored under the address, but somebody is under the same one without its +tag
}

// The four rules, in order. A disabled person stays out whatever else holds. Rule 4 (the named owner) applies only when no domains are set, so an installation with domains keeps today's behaviour. By an emailed link, a +tag of a stored address is no new person of the domain (a disabled person would come back by it): it needs an invitation of its own.
export function admit(
  input: AdmissionInput,
  config: { allowedEmailDomains: readonly string[]; ownerEmail: string },
): Admission | 'not_invited' | 'user_disabled' {
  if (input.disabled) return 'user_disabled';
  if (
    hostedDomainAllowed({ hd: input.hd }, config.allowedEmailDomains) &&
    (!input.storedUntagged || input.openInvitation)
  )
    return 'domain';
  if (input.acceptedInvitation) return 'joined';
  if (!input.bound && input.emailVerified && input.openInvitation) return 'invited';
  if (
    config.allowedEmailDomains.length === 0 &&
    input.emailVerified &&
    isOwnerEmail(input.email, config.ownerEmail)
  )
    return 'owner';
  return 'not_invited';
}
