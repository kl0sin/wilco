/** A team member's read-only look at the portal as a company's person sees it (Customer Service design, "View as customer"): the company, and the person when one was chosen. */
export interface Preview {
  company: string;
  person: string | null;
}

const KEY = 'wilco.portal-preview';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The preview of this tab: named by `?preview=<company>[&person=<person>]` on the address it opened (and then kept for the tab, so links inside the portal need nothing more and a reload stays in the preview), else the one kept. A malformed company is no preview. Blocked storage keeps nothing: the preview lasts while the address names it. */
export function readPreview(url: string): Preview | null {
  const query = new URL(url, 'http://x').searchParams;
  const company = query.get('preview');
  if (company !== null) {
    if (!UUID.test(company)) return null;
    const person = query.get('person');
    const preview = { company, person: person && UUID.test(person) ? person : null };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(preview));
    } catch {
      // Blocked storage.
    }
    return preview;
  }
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (
      typeof kept === 'object' &&
      kept !== null &&
      'company' in kept &&
      typeof kept.company === 'string' &&
      UUID.test(kept.company)
    ) {
      const person = 'person' in kept && typeof kept.person === 'string' ? kept.person : null;
      return { company: kept.company, person: person && UUID.test(person) ? person : null };
    }
  } catch {
    // Blocked storage or a value that is not ours.
  }
  return null;
}

/** "Back to wilco", or a session that is a customer's own: the tab is no longer in a preview. */
export function clearPreview(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Blocked storage keeps nothing.
  }
}

/** The preview header the portal API reads (`X-Wilco-Preview: <company>[:<person>]`). */
export const previewHeader = (preview: Preview): string =>
  preview.person ? `${preview.company}:${preview.person}` : preview.company;
