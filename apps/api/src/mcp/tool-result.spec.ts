import type { Logger } from '@nestjs/common';
import { apiError, validationFailed } from '../http/api-error.js';
import { runTool } from './tool-result.js';

const error = vi.fn();
const logger = { error } as unknown as Logger;

describe('tool results', () => {
  it('turns an outcome into text and structured content', async () => {
    expect(
      await runTool(async () => ({ text: 'FLT  Fleet', structured: { projects: [] } }), logger),
    ).toEqual({
      content: [{ type: 'text', text: 'FLT  Fleet' }],
      structuredContent: { projects: [] },
    });
  });
  it.each([
    [
      apiError(404, 'project_not_found', 'Project not found'),
      'Project not found. Call list_projects to see the keys you can use.',
      { code: 'project_not_found', message: 'Project not found' },
    ],
    [
      apiError(409, 'version_conflict', 'This issue has changed since you loaded it.', {
        version: 5,
      }),
      'This issue has changed since you loaded it. Call get_issue, then apply your change to version 5.',
      {
        code: 'version_conflict',
        message: 'This issue has changed since you loaded it.',
        version: 5,
      },
    ],
    [
      validationFailed({ title: 'too_small', 'labels.1': 'too_big' }),
      'Some fields are not valid. Check these fields: title, labels.1.',
      {
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { title: 'too_small', 'labels.1': 'too_big' },
      },
    ],
    [
      apiError(
        422,
        'unknown_status',
        'FLT-449 cannot move to "Doing". It can move to: In progress, Done.',
      ),
      'FLT-449 cannot move to "Doing". It can move to: In progress, Done.',
      {
        code: 'unknown_status',
        message: 'FLT-449 cannot move to "Doing". It can move to: In progress, Done.',
      },
    ],
    [
      apiError(409, 'project_importing', 'This project is being imported.'),
      'This project is being imported. Try again once the import has finished.',
      { code: 'project_importing', message: 'This project is being imported.' },
    ],
  ])('says what to do next after a coded error (%#)', async (error, text, structured) => {
    expect(await runTool(() => Promise.reject(error), logger)).toEqual({
      isError: true,
      content: [{ type: 'text', text }],
      structuredContent: { error: structured },
    });
  });
  it.each([
    [
      apiError(404, 'comment_not_found', 'Comment not found'),
      'Comment not found. Check the id, or call list_comments.',
    ],
    [
      apiError(409, 'comment_deleted', 'This comment was deleted.'),
      'This comment was deleted. The comment was deleted; nothing can change it.',
    ],
    [
      apiError(409, 'project_archived', 'This project is archived.'),
      'This project is archived. Nothing in it can be changed; read tools still work.',
    ],
  ])('gives the comment hints (%#)', async (error, text) => {
    expect((await runTool(() => Promise.reject(error), logger, 'get_comment')).content).toEqual([
      { type: 'text', text },
    ]);
  });
  it.each([
    [
      apiError(404, 'link_not_found', 'Link not found'),
      'Link not found. Check the keys, or call get_issue for its links.',
      { code: 'link_not_found', message: 'Link not found' },
    ],
    [
      apiError(409, 'already_linked', 'These issues are already linked.', { as: 'blocks' }),
      'These issues are already linked. Call unlink_issues first to change how they are linked.',
      { code: 'already_linked', message: 'These issues are already linked.', as: 'blocks' },
    ],
    [
      apiError(422, 'link_loop', 'This link would make a loop of blockers.', {
        path: ['DSP-1', 'DSP-2', 'DPF-3'],
      }),
      'This link would make a loop of blockers. The chain of blockers in path already leads back; link the other way or not at all.',
      {
        code: 'link_loop',
        message: 'This link would make a loop of blockers.',
        path: ['DSP-1', 'DSP-2', 'DPF-3'],
      },
    ],
    [
      apiError(
        422,
        'link_loop_unchecked',
        'This chain of blockers is too long to check; the link was not made.',
      ),
      'This chain of blockers is too long to check; the link was not made. The chain of blockers is too long to check; link fewer issues by blocks.',
      {
        code: 'link_loop_unchecked',
        message: 'This chain of blockers is too long to check; the link was not made.',
      },
    ],
  ])(
    'gives the link hints, with how the issues are linked and the chain (%#)',
    async (error, text, structured) => {
      expect(await runTool(() => Promise.reject(error), logger)).toEqual({
        isError: true,
        content: [{ type: 'text', text }],
        structuredContent: { error: structured },
      });
    },
  );
  it('names the read that gives the current version in a conflict, get_issue unless told', async () => {
    const conflict = () =>
      Promise.reject(
        apiError(409, 'version_conflict', 'This comment has changed since you loaded it.', {
          version: 3,
        }),
      );
    expect((await runTool(conflict, logger, 'get_comment')).content).toEqual([
      {
        type: 'text',
        text: 'This comment has changed since you loaded it. Call get_comment, then apply your change to version 3.',
      },
    ]);
    expect((await runTool(conflict, logger)).content).toEqual([
      {
        type: 'text',
        text: 'This comment has changed since you loaded it. Call get_issue, then apply your change to version 3.',
      },
    ]);
  });
  it('logs any other error and never sends its message', async () => {
    const result = await runTool(
      () => Promise.reject(new Error('relation "issue" leaked wilco_secret')),
      logger,
    );
    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'Internal error. Try again later.' }],
      structuredContent: {
        error: { code: 'internal_error', message: 'Internal error. Try again later.' },
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/relation|wilco_secret/);
    expect(error).toHaveBeenCalledTimes(1);
  });
  it('logs a coded error of status 500 or more, as the REST error filter does, and still answers its body', async () => {
    const logged = vi.fn();
    const own = { error: logged } as unknown as Logger;
    const result = await runTool(
      () => Promise.reject(apiError(503, 'unavailable', 'Try again later.')),
      own,
    );
    expect(result).toMatchObject({
      structuredContent: { error: { code: 'unavailable', message: 'Try again later.' } },
    });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('Try again later.'));
    logged.mockClear();
    await runTool(() => Promise.reject(apiError(404, 'project_not_found', 'Not found')), own);
    expect(logged).not.toHaveBeenCalled();
  });
  it("adds the same words to a limited token's not-found answers, whatever the key", async () => {
    const answer = (code: string, message: string) =>
      runTool(() => Promise.reject(apiError(404, code, message)), logger, 'get_issue', true);
    expect(await answer('project_not_found', 'Project not found')).toEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: "Project not found, or outside this token's projects. Call list_projects to see the keys you can use.",
        },
      ],
      structuredContent: {
        error: {
          code: 'project_not_found',
          message: "Project not found, or outside this token's projects.",
        },
      },
    });
    expect((await answer('issue_not_found', 'Issue not found')).content).toEqual([
      {
        type: 'text',
        text: "Issue not found, or outside this token's projects. Check the key, or call search_issues.",
      },
    ]);
    // Without a limit, and for any other code, the answer is as it was.
    expect(
      (
        await runTool(
          () => Promise.reject(apiError(404, 'issue_not_found', 'Issue not found')),
          logger,
        )
      ).content,
    ).toEqual([{ type: 'text', text: 'Issue not found. Check the key, or call search_issues.' }]);
    expect((await answer('comment_not_found', 'Comment not found')).content).toEqual([
      { type: 'text', text: 'Comment not found. Check the id, or call list_comments.' },
    ]);
  });
  it('names a field once: after a sentence that names each, no list of them follows', async () => {
    const result = await runTool(
      () =>
        Promise.reject(
          apiError(
            422,
            'validation_failed',
            'Due takes a date as YYYY-MM-DD. Also not valid: assignee.',
            {
              fields: { assigneeId: 'unknown', 'fields.Due': 'invalid' },
            },
          ),
        ),
      logger,
    );
    expect(result).toMatchObject({
      content: [
        { type: 'text', text: 'Due takes a date as YYYY-MM-DD. Also not valid: assignee.' },
      ],
      structuredContent: {
        error: { fields: { assignee: 'unknown', 'fields.Due': 'invalid' } },
      },
    });
  });

  it('names the fields as the tool takes them, not as the service does', async () => {
    const result = await runTool(
      () => Promise.reject(validationFailed({ assigneeId: 'unknown', typeId: 'unknown' })),
      logger,
    );
    expect(result).toMatchObject({
      content: [
        { type: 'text', text: 'Some fields are not valid. Check these fields: assignee, type.' },
      ],
      structuredContent: { error: { fields: { assignee: 'unknown', type: 'unknown' } } },
    });
  });
});
