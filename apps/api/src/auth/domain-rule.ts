// Only Google's hosted-domain claim counts: an address that merely ends with an allowed domain proves nothing.
export function hostedDomainAllowed(
  profile: Record<string, unknown> | undefined,
  allowed: readonly string[],
): boolean {
  const hd = profile?.hd;
  return (
    typeof hd === 'string' && allowed.some((domain) => domain.toLowerCase() === hd.toLowerCase())
  );
}
