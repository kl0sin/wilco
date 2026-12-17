import { expect, type APIRequestContext, type Page } from '@playwright/test';

// Customer Service for the flows (Customer Service web plan, Task 1): a stamped company with its people and projects, a project's Customer Service switched on, and a customer signed in to the portal. Every write goes through the API as the request's person (Anna, an Owner), with the origin the API asks writes for.

/** A write through the API, waiting for its answer. */
async function send(
  request: APIRequestContext,
  origin: string,
  method: 'post' | 'put' | 'patch',
  path: string,
  data: object,
): Promise<Record<string, unknown>> {
  const answer = await request[method](`/api/v1${path}`, { data, headers: { origin } });
  expect(
    [200, 201, 204],
    `${method} ${path} answered ${answer.status()}: ${await answer.text()}`,
  ).toContain(answer.status());
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

/** A company with one person who may use the projects named (by key; each must have Customer Service on before its access is given). Answers the company's and the person's ids. */
export async function addCustomer(
  page: Page,
  options: {
    company: string;
    shortName?: string;
    name: string;
    email: string;
    projects: string[];
  },
): Promise<{ companyId: string; personId: string }> {
  const origin = new URL(page.url()).origin;
  const company = await send(page.request, origin, 'post', '/customers', {
    name: options.company,
    ...(options.shortName ? { shortName: options.shortName } : {}),
  });
  const companyId = String(company['id']);
  const person = await send(page.request, origin, 'post', `/customers/${companyId}/people`, {
    email: options.email,
    name: options.name,
  });
  for (const key of options.projects)
    await send(page.request, origin, 'put', `/customers/${companyId}/projects/${key}`, {});
  return { companyId, personId: String(person['id']) };
}

/** Switches a project's Customer Service on with the three offered kinds, then sets what `changes` names (the public name, information, hours, contact, targets: the fields of `PATCH /projects/:key/service`). */
export async function serviceOn(
  page: Page,
  key: string,
  changes: Record<string, unknown> = {},
): Promise<void> {
  const origin = new URL(page.url()).origin;
  const version = async () =>
    (
      (await (await page.request.get(`/api/v1/projects/${key}/service`)).json()) as {
        version: number;
      }
    ).version;
  await send(page.request, origin, 'post', `/projects/${key}/service/on`, {
    version: await version(),
    defaults: true,
  });
  if (Object.keys(changes).length)
    await send(page.request, origin, 'patch', `/projects/${key}/service`, {
      version: await version(),
      ...changes,
    });
}

/** Signs a customer person in through the development sign-in (by request: the team's sign-in page is not theirs), then opens the portal. */
export async function signInCustomer(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/support/sign-in');
  const answer = await page.request.post('/api/auth/dev/sign-in', {
    data: { email, name },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(answer.status(), `the development sign-in answered ${answer.status()}`).toBe(200);
  await page.goto('/support');
}

/** A customer raises a request through the portal API, about the product named as customers see it, of its first kind; answers the request's number. */
export async function raiseRequest(
  customer: Page,
  product: string,
  title: string,
  message: string,
): Promise<number> {
  const origin = new URL(customer.url()).origin;
  const products = (await (await customer.request.get('/api/v1/portal/projects')).json()) as {
    id: string;
    name: string;
    kinds: { id: string }[];
  }[];
  const chosen = products.find((each) => each.name === product);
  expect(chosen, `the portal offers ${product}`).toBeDefined();
  const made = await send(customer.request, origin, 'post', '/portal/requests', {
    project: chosen!.id,
    kind: chosen!.kinds[0]!.id,
    title,
    message,
  });
  return Number(made['number']);
}

/** A team member's reply to the customer on a request's issue. */
export async function teamReply(page: Page, issueKey: string, text: string): Promise<void> {
  await send(page.request, new URL(page.url()).origin, 'post', `/issues/${issueKey}/comments`, {
    body: text,
    visibility: 'public',
  });
}

/** Moves a request's issue to Done (the software template allows any move and asks no resolution). */
export async function finishIssue(page: Page, issueKey: string): Promise<void> {
  const projectKey = issueKey.split('-')[0]!;
  const project = (await (await page.request.get(`/api/v1/projects/${projectKey}`)).json()) as {
    statuses: { id: string; name: string }[];
  };
  const { version } = (await (await page.request.get(`/api/v1/issues/${issueKey}`)).json()) as {
    version: number;
  };
  await send(page.request, new URL(page.url()).origin, 'post', `/issues/${issueKey}/transition`, {
    version,
    toStatusId: project.statuses.find((status) => status.name === 'Done')!.id,
  });
}
