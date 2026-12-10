import { Logger } from '@nestjs/common';
import type { Config } from '../config/config.js';
import { newestRelease, UpdateCheck } from './update-check.js';

type Release = { tag_name: string; draft: boolean; prerelease: boolean; published_at: string };
const release = (tag: string, more: Partial<Release> = {}): Release => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  published_at: '2026-12-09T08:00:00Z',
  ...more,
});
// What GitHub's list carries besides: links, the author and the notes, about 6 KB a release.
const asGitHub = (r: Release, notes = 'n'.repeat(4500)) => ({
  ...r,
  html_url: `https://github.com/kl0sin/wilco/releases/tag/${r.tag_name}`,
  author: { login: 'anna', url: 'https://api.github.com/users/anna' },
  body: notes,
});
const link = (version: string) => `https://github.com/kl0sin/wilco/releases/tag/v${version}`;

describe('newestRelease', () => {
  it('takes the highest X.Y.Z, compared as numbers, and says whether it is in the running line', () => {
    expect(newestRelease('0.1.1', [release('v0.1.9'), release('v0.1.10')])).toEqual({
      version: '0.1.10',
      url: link('0.1.10'),
      publishedAt: '2026-12-09T08:00:00Z',
      kind: 'patch',
    });
    expect(newestRelease('0.1.1', [release('v0.2.0')])?.kind).toBe('minor');
    expect(newestRelease('0.9.3', [release('v1.0.0')])?.kind).toBe('minor');
  });

  it('tells of a patch in the running line before a newer line', () => {
    const both = [release('v0.2.0'), release('v0.1.2'), release('v0.3.1')];
    expect(newestRelease('0.1.1', both)).toMatchObject({ version: '0.1.2', kind: 'patch' });
    expect(newestRelease('0.1.2', both)).toMatchObject({ version: '0.3.1', kind: 'minor' });
  });

  it('is null when nothing newer is out', () => {
    expect(newestRelease('0.2.0', [release('v0.1.5'), release('v0.2.0')])).toBeNull();
    expect(newestRelease('0.2.0', [])).toBeNull();
  });

  it('ignores drafts, pre-releases and tags that are not vX.Y.Z', () => {
    const others = [
      release('v0.3.0', { draft: true }),
      release('v0.3.0-rc.1'),
      release('v0.4.0', { prerelease: true }),
      release('0.5.0'),
      release('v0.6'),
      release('nightly'),
    ];
    expect(newestRelease('0.1.0', others)).toBeNull();
  });

  it('passes over a tag with a leading zero, which names no release it could link to', () => {
    expect(
      newestRelease('0.1.1', [release('v0.01.5'), release('v0.1.02'), release('v00.2.0')]),
    ).toBeNull();
    expect(newestRelease('0.01.1', [release('v0.1.2')])).toBeNull();
    expect(newestRelease('0.1.9', [release('v0.1.10')])?.version).toBe('0.1.10');
  });
});

describe('UpdateCheck', () => {
  const config = (more: Partial<Config> = {}) =>
    ({ version: '0.1.1', updateCheck: true, nodeEnv: 'production', ...more }) as Config;
  const answer = (body: unknown, status = 200) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  const checkWith = (cfg: Config, reply: () => Promise<Response> | Response) => {
    const check = new UpdateCheck(cfg);
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    check.fetch = async (url, init) => {
      calls.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return reply();
    };
    check.now = () => new Date('2026-12-10T06:00:00Z');
    return { check, calls };
  };
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('asks GitHub for the releases with the version in the User-Agent, and keeps the newest', async () => {
    const { check, calls } = checkWith(config(), () =>
      answer([release('v0.2.0'), release('v0.1.0')]),
    );
    expect(check.read()).toEqual({ current: '0.1.1', checkedAt: null, newest: null });
    await check.run();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.github.com/repos/kl0sin/wilco/releases?per_page=30');
    expect(calls[0]?.init?.headers).toEqual({
      Accept: 'application/vnd.github+json',
      'User-Agent': 'wilco/0.1.1',
    });
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    expect(check.read()).toEqual({
      current: '0.1.1',
      checkedAt: '2026-12-10T06:00:00.000Z',
      newest: {
        version: '0.2.0',
        url: link('0.2.0'),
        publishedAt: '2026-12-09T08:00:00Z',
        kind: 'minor',
      },
    });
  });

  it('says whether the image is pinned to a full version, and nothing when that is unknown', () => {
    const read = (imagePinned: boolean | undefined) =>
      checkWith(config({ imagePinned }), () => answer([])).check.read();
    expect(read(true).pinned).toBe(true);
    expect(read(false).pinned).toBe(false);
    expect(read(undefined)).not.toHaveProperty('pinned');
  });

  it('reads a full page of 30 releases with their notes', async () => {
    const page = Array.from({ length: 30 }, (_, i) => asGitHub(release(`v0.${30 - i}.0`)));
    expect(JSON.stringify(page).length).toBeGreaterThan(64 * 1024);
    const { check } = checkWith(config(), () => answer(page));
    await check.run();
    expect(check.read().newest?.version).toBe('0.30.0');
  });

  it('never asks when the check is off or the version is not X.Y.Z', async () => {
    for (const cfg of [
      config({ updateCheck: false }),
      config({ version: 'dev' }),
      config({ version: 'main' }),
      config({ version: '0.2.0-rc.1' }),
    ]) {
      const { check, calls } = checkWith(cfg, () => answer([release('v9.0.0')]));
      check.onApplicationBootstrap();
      await check.run();
      check.onApplicationShutdown();
      expect(calls).toEqual([]);
      expect(check.read()).toEqual({ current: cfg.version, checkedAt: null, newest: null });
    }
  });

  it('keeps the last good answer through a failure, with one warning line and no stack', async () => {
    const replies: (() => Response)[] = [
      () => answer([release('v0.1.2')]),
      () => answer({ message: 'API rate limit exceeded' }, 403),
      () => answer('<html>'),
      () => answer({ not: 'a list' }),
      () => answer([{ tag_name: 'v0.1.3' }]),
      () => {
        throw new TypeError('fetch failed');
      },
      () => answer(JSON.stringify([asGitHub(release('v0.1.4'), 'n'.repeat(1_100_000))])),
    ];
    let next = 0;
    const { check } = checkWith(config(), () => replies[next++]!());
    for (const _ of replies) await check.run();
    expect(next).toBe(replies.length);
    expect(check.read().newest?.version).toBe('0.1.2');
    expect(check.read().checkedAt).toBe('2026-12-10T06:00:00.000Z');
    expect(warn.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { msg: 'update check failed', reason: 'GitHub answered 403' },
      { msg: 'update check failed', reason: expect.stringContaining('JSON') },
      { msg: 'update check failed', reason: 'GitHub answered something other than releases' },
      { msg: 'update check failed', reason: 'GitHub answered something other than releases' },
      { msg: 'update check failed', reason: 'fetch failed' },
      { msg: 'update check failed', reason: 'GitHub answered more than 1 MB' },
    ]);
  });

  it('sends one request at a time', async () => {
    let release_: (r: Response) => void = () => undefined;
    const { check, calls } = checkWith(
      config(),
      () => new Promise<Response>((resolve) => (release_ = resolve)),
    );
    const first = check.run();
    await check.run();
    expect(calls).toHaveLength(1);
    release_(answer([release('v0.1.2')]));
    await first;
    expect(check.read().newest?.version).toBe('0.1.2');
  });
});
