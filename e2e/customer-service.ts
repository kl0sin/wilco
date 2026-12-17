import { expect, request, type APIRequestContext, type Page } from '@playwright/test';

// Customer Service for the team's flows (Customer Service web plan, Tasks 6 to 9): a stamped project switched on, a stamped company with a person who may use it, and requests raised by that person through the portal's API (the portal's screens are another lane's). Every write goes through the API as the signed-in Owner on `page`, or as the customer on their own request context.

const origin = (page: Page) => new URL(page.url()).origin;

async function call<T>(
  page: Page,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: object,
): Promise<T> {
  const answer = await page.request[method](`/api/v1${path}`, {
    ...(data ? { data } : {}),
    headers: { origin: origin(page) },
  });
  expect(
    answer.ok(),
    `${method.toUpperCase()} ${path}: ${answer.status()} ${await answer.text()}`,
  ).toBe(true);
  return (answer.status() === 204 ? null : await answer.json()) as T;
}

export interface Service {
  version: number;
  kinds: { id: string; label: string }[];
}

/** A stamped software project with Customer Service on (its three default kinds), and optional targets. */
export async function projectWithService(
  page: Page,
  key: string,
  name: string,
  targets?: { firstReplyMinutes: number | null; solveMinutes: number | null },
): Promise<{ id: string; kinds: Service['kinds'] }> {
  const project = await call<{ id: string }>(page, 'post', '/projects', {
    key,
    name,
    template: 'software',
    visibility: 'organisation',
  });
  let service = await call<Service>(page, 'get', `/projects/${key}/service`);
  service = await call<Service>(page, 'post', `/projects/${key}/service/on`, {
    version: service.version,
    defaults: true,
  });
  if (targets)
    service = await call<Service>(page, 'patch', `/projects/${key}/service`, {
      version: service.version,
      targets: { ...targets, workingHours: null, timeZone: null },
    });
  return { id: project.id, kinds: service.kinds };
}

/** A stamped company with one person, given the projects. */
export async function companyWithPerson(
  page: Page,
  company: { name: string; shortName?: string },
  person: { name: string; email: string },
  keys: readonly string[],
): Promise<{ id: string; personId: string }> {
  const made = await call<{ id: string }>(page, 'post', '/customers', company);
  const added = await call<{ id: string }>(page, 'post', `/customers/${made.id}/people`, person);
  for (const key of keys) await call(page, 'put', `/customers/${made.id}/projects/${key}`);
  return { id: made.id, personId: added.id };
}

/** The customer, signed in through the development sign-in on a request context of their own. Dispose of it at the end. */
export async function customerSession(
  page: Page,
  person: { name: string; email: string },
): Promise<APIRequestContext> {
  const base = origin(page);
  const customer = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
  const signed = await customer.post('/api/auth/dev/sign-in', { data: person });
  expect(signed.ok(), `customer sign-in: ${signed.status()}`).toBe(true);
  return customer;
}

/** A request the customer raises through the portal's API: its number per company. */
export async function raiseRequest(
  customer: APIRequestContext,
  project: { id: string; kinds: Service['kinds'] },
  title: string,
  message: string,
): Promise<number> {
  const answer = await customer.post('/api/v1/portal/requests', {
    data: { project: project.id, kind: project.kinds[0]!.id, title, message },
  });
  expect(answer.ok(), `raise: ${answer.status()} ${await answer.text()}`).toBe(true);
  return ((await answer.json()) as { number: number }).number;
}

/** The team's key of a request, found by its title in the project's issues. */
export async function keyOf(page: Page, key: string, title: string): Promise<string> {
  const list = await call<{ items: { key: string; title: string }[] }>(
    page,
    'get',
    `/projects/${key}/issues?customer=1`,
  );
  const found = list.items.find((item) => item.title === title);
  expect(found, `no request titled ${title} in ${key}`).toBeTruthy();
  return found!.key;
}
