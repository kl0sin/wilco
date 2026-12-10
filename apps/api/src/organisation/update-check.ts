import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { WilcoVersion } from '@wilco/contracts';
import { z } from 'zod';
import { CONFIG, type Config } from '../config/config.js';

type Newest = NonNullable<WilcoVersion['newest']>;

// Always github.com, whatever GITHUB_API_URL says: that is where an organisation's own code is, not where wilco is released.
const RELEASES = 'https://api.github.com/repos/kl0sin/wilco/releases?per_page=30';
const FIRST_MS = 10_000;
const EVERY_MS = 24 * 60 * 60_000;
const TIMEOUT_MS = 5_000;
// A release with its notes is about 6 KB on GitHub's list, so a full page of 30 is about 200 KB.
const MAX_BYTES = 1024 * 1024;

const releasesSchema = z.array(
  z.object({
    tag_name: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    published_at: z.iso.datetime().nullable(),
  }),
);
type Release = z.infer<typeof releasesSchema>[number];

// Each part is 0 or a number without a leading zero (semver's rule): `v0.01.5` would read as 0.1.5 and link to a tag that does not exist.
const parts = (version: string): number[] | undefined =>
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version)?.slice(1).map(Number);
const compare = (a: number[], b: number[]): number =>
  a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;

// The release to tell of, or null: the highest published vX.Y.Z in the running X.Y line above `current` (a patch: pull and start again), else the highest in a newer line (a minor: change the tag). A patch comes first, so an install on 0.1.1 hears of 0.1.2 even when 0.2.0 is out, and of 0.2.0 once it runs 0.1.2. Drafts, pre-releases and other tags are passed over.
export function newestRelease(current: string, releases: readonly Release[]): Newest | null {
  const running = parts(current);
  if (!running) return null;
  let patch: { at: number[]; release: Release } | undefined;
  let line: { at: number[]; release: Release } | undefined;
  for (const release of releases) {
    if (release.draft || release.prerelease || !release.published_at) continue;
    const at = release.tag_name.startsWith('v') ? parts(release.tag_name.slice(1)) : undefined;
    if (!at || compare(at, running) <= 0) continue;
    const same = at[0] === running[0] && at[1] === running[1];
    if (same && (!patch || compare(at, patch.at) > 0)) patch = { at, release };
    if (!same && (!line || compare(at, line.at) > 0)) line = { at, release };
  }
  const best = patch ?? line;
  if (!best) return null;
  const version = best.at.join('.');
  return {
    version,
    url: `https://github.com/kl0sin/wilco/releases/tag/v${version}`,
    publishedAt: best.release.published_at!,
    kind: best === patch ? 'patch' : 'minor',
  };
}

// The update notice's check (update notice design): shortly after start and then once a day, one GET of wilco's releases, kept in memory only. Never at request time; a failure keeps the last good answer.
@Injectable()
export class UpdateCheck implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('UpdateCheck');
  // Replaced by the specs, which drive `run` themselves with no timer and no network.
  fetch: typeof fetch = (input, init) => fetch(input, init);
  now = (): Date => new Date();
  private checkedAt: Date | null = null;
  private newest: Newest | null = null;
  private running = false;
  private first: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  // Only a release build (a plain X.Y.Z) asks: `dev` and `main` have nothing to compare.
  private get on(): boolean {
    return this.config.updateCheck && parts(this.config.version) !== undefined;
  }

  onApplicationBootstrap(): void {
    // The tests run a check themselves, when they mean to.
    if (this.config.nodeEnv === 'test' || !this.on) return;
    this.first = setTimeout(() => void this.run(), FIRST_MS).unref();
    this.timer = setInterval(() => void this.run(), EVERY_MS).unref();
  }

  onApplicationShutdown(): void {
    clearTimeout(this.first);
    clearInterval(this.timer);
  }

  read(): WilcoVersion {
    return {
      current: this.config.version,
      checkedAt: this.checkedAt?.toISOString() ?? null,
      newest: this.newest,
      ...(this.config.imagePinned === undefined ? {} : { pinned: this.config.imagePinned }),
    };
  }

  async run(): Promise<void> {
    if (!this.on || this.running) return;
    this.running = true;
    try {
      const listed = releasesSchema.safeParse(JSON.parse(await this.download()));
      if (!listed.success) throw new Error('GitHub answered something other than releases');
      this.newest = newestRelease(this.config.version, listed.data);
      this.checkedAt = this.now();
    } catch (error) {
      this.logger.warn({
        msg: 'update check failed',
        reason: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.running = false;
    }
  }

  // The timeout covers the body too: the signal ends the stream.
  private async download(): Promise<string> {
    const response = await this.fetch(RELEASES, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `wilco/${this.config.version}`,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`GitHub answered ${response.status}`);
    }
    if (response.body === null) return '';
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('GitHub answered more than 1 MB');
      }
      chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  }
}
