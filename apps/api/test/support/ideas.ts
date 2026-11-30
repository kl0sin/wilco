import { type Issue, issueSchema, projectDetailSchema } from '@wilco/contracts';
import type { Fleet } from './fleet.js';
import { client, type Person } from './http.js';

// The Ideas board and delivery work through the routes, as people make them.

/** Makes the organisation's Ideas board (IDEA) from its template as Anna, the Owner. */
export async function startBoard(f: Fleet): Promise<void> {
  await client(f.app, f.anna)
    .post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' })
    .expect(201);
}

/** Puts an idea in as the person (Anna unless named). */
export async function putIdea(f: Fleet, title: string, who: Person = f.anna): Promise<Issue> {
  return issueSchema.parse(
    (await client(f.app, who).post('/projects/IDEA/issues', { title }).expect(201)).body,
  );
}

/** Makes a delivery project from the software template (Task, Bug, Epic) as Anna. */
export async function startDelivery(
  f: Fleet,
  key: string,
  name: string,
  visibility = 'organisation',
): Promise<void> {
  await client(f.app, f.anna)
    .post('/projects', { key, name, template: 'software', visibility })
    .expect(201);
}

/** An issue of a delivery project made as Anna: a task, or an epic, or a task in the epic `parent` (its id). */
export async function deliveryIssue(
  f: Fleet,
  key: string,
  title: string,
  how: { epic?: true; parent?: string } = {},
): Promise<Issue> {
  const project = projectDetailSchema.parse(
    (await client(f.app, f.anna).get(`/projects/${key}`).expect(200)).body,
  );
  const typeId = project.types.find((t) => t.name === (how.epic ? 'Epic' : 'Task'))?.id;
  return issueSchema.parse(
    (
      await client(f.app, f.anna)
        .post(`/projects/${key}/issues`, {
          title,
          typeId,
          ...(how.parent === undefined ? {} : { parentId: how.parent }),
        })
        .expect(201)
    ).body,
  );
}

/** Starts the project's own Ideas as Anna (or `who`): 201 when made, 200 when brought back; answers its key. */
export async function startIdeasOf(f: Fleet, key: string, who: Person = f.anna): Promise<string> {
  const answer = await client(f.app, who).post(`/projects/${key}/ideas`);
  if (answer.status !== 201 && answer.status !== 200)
    throw new Error(`Starting ${key}'s ideas answered ${answer.status}.`);
  return (answer.body as { key: string }).key;
}
