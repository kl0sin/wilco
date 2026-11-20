// Only Google's hosted-domain claim counts: an address that merely ends with an allowed domain proves nothing. The claim must be plain ASCII before it is lower-cased, because some other characters lower-case to ASCII letters (the Kelvin sign becomes `k`).
export function hostedDomainAllowed(
  profile: Record<string, unknown> | undefined,
  allowed: readonly string[],
): boolean {
  const hd = profile?.hd;
  if (typeof hd !== 'string' || !/^[A-Za-z0-9.-]+$/.test(hd)) return false;
  return allowed.some((domain) => domain.toLowerCase() === hd.toLowerCase());
}

// Whether a stored address is the one OWNER_EMAIL names (already lower-cased by loadConfig). Only plain ASCII can match, for the same reason as above.
export function isOwnerEmail(email: string, ownerEmail: string): boolean {
  return /^[\x21-\x7e]+$/.test(email) && email.toLowerCase() === ownerEmail;
}
