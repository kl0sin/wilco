// The Customer Service state the guide's pictures show (Customer Service design), made through the public API on a seeded stack, each part only if missing, so the categories that need it (start, issues, views, admin) each call it and any of them can run alone. Dispatch has Customer Service on, around the clock with a 4 h first reply and a 2-day solve, Piotr on Who hears about requests, and three companies with access: Northwind Logistics (Lena P., Marek D.), Oakline Haulage (Iza K.) and Vistula Parcel (Tomasz B.). Their seven requests: two waiting for a first reply, one where Lena P. answered the team (in the running sprint, assigned to Jan S., so the board shows a request), two the team replied to, and two solved. Customers sign in through the development sign-in, as the team does. Not a category: shots.mjs runs only the files its categories name.
const SERVICE = {
  publicName: 'Route planner',
  info: 'Route planning and the driver app for your vans.',
  supportHours: 'Mon to Fri, 8:00 to 18:00 CET',
  contact: 'Vans stopped on the road? Call the duty line, +44 20 7946 0120.',
  targets: { firstReplyMinutes: 240, solveMinutes: 2 * 1440, workingHours: null, timeZone: null },
};
const COMPANIES = [
  {
    name: 'Northwind Logistics',
    shortName: 'Northwind',
    people: [
      { name: 'Lena P.', email: 'lena@northwind.example' },
      { name: 'Marek D.', email: 'marek@northwind.example' },
    ],
  },
  {
    name: 'Oakline Haulage',
    shortName: 'Oakline',
    people: [{ name: 'Iza K.', email: 'iza@oakline.example' }],
  },
  {
    name: 'Vistula Parcel',
    shortName: 'Vistula',
    people: [{ name: 'Tomasz B.', email: 'tomasz@vistula.example' }],
  },
];
/** Each request: who raises it, its title and message, then what the team and the customer write on it, in order (`note` and `reply` by a team member, `answer` by the customer), and where it ends. */
const REQUESTS = [
  {
    by: 'lena',
    title: 'Route export leaves out the last stop',
    message:
      'When I export Tuesday’s routes to CSV, the last stop of each van is missing. Drivers noticed it this morning.',
    talk: [
      ['note', 'anna', 'Reproduced on the CSV export: the loop stops one row early.'],
      [
        'reply',
        'anna',
        'Thanks, Lena. We found it: the export drops the last row. A fix ships tonight.',
      ],
      ['answer', 'lena', 'Great, thank you. Will the old exports be corrected too?'],
    ],
    assignee: 'jan',
    sprint: true,
  },
  {
    by: 'tomasz',
    title: 'Import from our TMS fails at row 214',
    message:
      'The nightly import from our TMS stops with an error at row 214. The rows before it arrive.',
    talk: [
      ['note', 'tom', 'Row 214 has a postcode with a space at the end. The parser should trim it.'],
      [
        'reply',
        'tom',
        'Thanks, Tomasz. Row 214 has a space after the postcode. Can your TMS trim it, or would you rather we accept it?',
      ],
    ],
    assignee: 'tom',
  },
  {
    by: 'lena',
    title: 'Routes as a PDF for drivers',
    message:
      'Some of our drivers would like the day’s route on paper. Could the planner print a route as a PDF, one page per van?',
    talk: [
      [
        'reply',
        'anna',
        'Thanks for the idea, Lena. We have put it on our plans for January and will tell you when it is ready to try.',
      ],
    ],
  },
  {
    by: 'marek',
    title: 'Drivers see yesterday’s routes after midnight',
    message: 'Between midnight and 1:00 the driver app still shows the previous day.',
    talk: [
      ['note', 'piotr', 'Time zone of the day switch: it used UTC.'],
      ['reply', 'piotr', 'Fixed: the app now switches days at midnight your time.'],
    ],
    done: 'piotr',
  },
  {
    by: 'iza',
    title: 'Route names cut off on the tablet',
    message:
      'Long route names end with "…" on the tablet, so drivers cannot tell two routes apart.',
    talk: [
      [
        'reply',
        'piotr',
        'Thanks, Iza. Names now wrap onto a second line instead. Could you have a look?',
      ],
      ['answer', 'iza', 'Looks good, thanks.'],
    ],
    done: 'piotr',
  },
  {
    by: 'iza',
    title: 'Invoice export misses the VAT number',
    message: 'Our invoices exported from the planner have an empty VAT number field.',
    talk: [],
  },
  {
    by: 'lena',
    title: 'Holiday routes do not open in the planner',
    message: 'The planner shows no routes for the Monday after the holiday. Drivers start at 6:00.',
    talk: [],
  },
];

/** Signs a customer (or a seeded team member, for the README's shots) in through the development sign-in; answers a fetch that carries their session. */
export async function customer(BASE, { name, email }) {
  const signed = await fetch(`${BASE}/api/auth/dev/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ email, name }),
  });
  if (!signed.ok) throw new Error(`Sign-in of ${email}: ${signed.status}`);
  const cookie = signed.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  return async (method, path, body) => {
    const response = await fetch(BASE + path, {
      method,
      headers: { cookie, origin: BASE, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
}

/** Makes what is missing of Dispatch's Customer Service; answers the companies by name. */
export async function requests({ BASE, as }) {
  const team = { anna: await as('anna'), piotr: await as('piotr'), tom: await as('tom') };
  const anna = team.anna;
  let service = await anna('GET', '/api/v1/projects/DSP/service');
  if (!service.enabled)
    service = await anna('POST', '/api/v1/projects/DSP/service/on', {
      version: service.version,
      defaults: true,
    });
  if (service.publicName !== SERVICE.publicName)
    service = await anna('PATCH', '/api/v1/projects/DSP/service', {
      version: service.version,
      ...SERVICE,
    });
  const users = await anna('GET', '/api/v1/users');
  const idOf = (name) => users.find((each) => each.name === name).id;
  if (!service.watchers.some((each) => each.name === 'Piotr'))
    await anna('PUT', `/api/v1/projects/DSP/service/watchers/${idOf('Piotr')}`);

  const { companies } = await anna('GET', '/api/v1/customers');
  const byName = {};
  for (const company of COMPANIES) {
    let made = companies.find((each) => each.name === company.name);
    if (!made) {
      made = await anna('POST', '/api/v1/customers', {
        name: company.name,
        shortName: company.shortName,
      });
      for (const person of company.people)
        await anna('POST', `/api/v1/customers/${made.id}/people`, person);
      await anna('PUT', `/api/v1/customers/${made.id}/projects/DSP`);
    }
    byName[company.name] = made;
  }

  const { items } = await anna('GET', '/api/v1/projects/DSP/issues?customer=1');
  if (items.length) return byName;
  const people = Object.fromEntries(
    COMPANIES.flatMap((company) => company.people).map((person) => [
      person.email.split('@')[0],
      person,
    ]),
  );
  const customers = {};
  for (const [who, person] of Object.entries(people)) customers[who] = await customer(BASE, person);
  const writer = (who) => team[who] ?? (team[who] = as(who));
  const project = await anna('GET', '/api/v1/projects/DSP');
  const done = project.statuses.find((status) => status.name === 'Done');
  for (const request of REQUESTS) {
    const portal = customers[request.by];
    const products = await portal('GET', '/api/v1/portal/projects');
    const product = products.find((each) => each.name === SERVICE.publicName);
    const { number } = await portal('POST', '/api/v1/portal/requests', {
      project: product.id,
      kind: product.kinds[0].id,
      title: request.title,
      message: request.message,
    });
    const listed = await anna('GET', '/api/v1/projects/DSP/issues?customer=1');
    const key = listed.items.find((each) => each.title === request.title).key;
    for (const [what, who, text] of request.talk)
      if (what === 'answer')
        await customers[who]('POST', `/api/v1/portal/requests/${number}/replies`, { text });
      else
        await (
          await writer(who)
        )('POST', `/api/v1/issues/${key}/comments`, {
          body: text,
          visibility: what === 'note' ? 'internal' : 'public',
        });
    if (request.assignee) {
      const issue = await anna('GET', `/api/v1/issues/${key}`);
      await anna('PATCH', `/api/v1/issues/${key}`, {
        version: issue.version,
        assigneeId: idOf(request.assignee === 'jan' ? 'Jan S.' : 'Tom R.'),
      });
    }
    if (request.sprint)
      await team.piotr('POST', '/api/v1/projects/DSP/order', {
        keys: [key],
        sprint: 2,
        at: 'bottom',
      });
    if (request.done) {
      const issue = await anna('GET', `/api/v1/issues/${key}`);
      await (
        await writer(request.done)
      )('POST', `/api/v1/issues/${key}/transition`, {
        version: issue.version,
        toStatusId: done.id,
      });
    }
  }
  return byName;
}

/** The pace as a team with a month of requests has it ("Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time"): a fresh stack's requests were all answered within the minute. Routed into a page's reads of the queue and the settings, as admin.mjs routes GitHub's answers. */
export async function routePace(page) {
  const pace = { firstReplyMinutes: 180, solveMinutes: 2 * 1440, onTimeInTen: 9, dayMinutes: 1440 };
  await page.route(/\/api\/v1\/projects\/DSP\/(requests|service)(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), pace } });
  });
}
