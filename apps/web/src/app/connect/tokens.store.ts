import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  MAX_ACTIVE_TOKENS,
  createdTokenSchema,
  projectListSchema,
  tokenListSchema,
  tokenSchema,
  type ApiError,
  type CreateToken,
  type CreatedToken,
  type Token,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ideasPlaces, parentOf } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { NOW } from '../ui/format/now';

/** A project the token form offers: what the picker shows, nothing more. */
export interface TokenProject {
  id: string;
  key: string;
  name: string;
}

interface Answer {
  mcpUrl: string;
  /** The sign-in address (/mcp/oauth), null where OAuth is off. */
  oauthUrl: string | null;
  /** The install is on the internet over https, so Claude's servers reach it. */
  public: boolean;
  /** Claude Desktop's add-on, null where sign-in is off. */
  mcpbUrl: string | null;
  tokens: readonly Token[];
  projects: readonly TokenProject[];
}

export type CreateOutcome = { ok: true; created: CreatedToken } | { ok: false; error: ApiError };

/** The person's tokens, the address assistants connect to, and the projects the form may limit a token to. Provided by the page; it shows no toast and navigates nowhere (docs/design/design-system.md 7.2), and it never keeps a secret: `create` hands the one answer that carries it to the caller and keeps the token alone. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class TokensStore {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);
  private readonly tasks = inject(PendingTasks);
  private readonly now = inject(NOW);
  private readonly answer = signal<Answer | null>(null);
  private readonly failed = signal(false);
  /** Counts loads and local changes: only an answer asked for after the latest of them is kept. */
  private run = 0;

  readonly status = computed<'loading' | 'failed' | 'ready'>(() =>
    this.failed() ? 'failed' : this.answer() ? 'ready' : 'loading',
  );
  readonly mcpUrl = computed(() => this.answer()?.mcpUrl ?? null);
  readonly oauthUrl = computed(() => this.answer()?.oauthUrl ?? null);
  readonly public = computed(() => this.answer()?.public ?? false);
  readonly mcpbUrl = computed(() => this.answer()?.mcpbUrl ?? null);
  /** Unrevoked and unexpired at the time they are split, newest first, as the API orders them. */
  readonly active = computed(() => this.split().active);
  /** Revoked or expired within the last 30 days, newest first. */
  readonly ended = computed(() => this.split().ended);
  readonly projects = computed(() => this.answer()?.projects ?? []);
  readonly atCap = computed(() => this.active().length >= MAX_ACTIVE_TOKENS);

  private readonly split = computed(() => {
    const now = this.now().getTime();
    const tokens = this.answer()?.tokens ?? [];
    const live = (token: Token) => token.revokedAt === null && Date.parse(token.expiresAt) > now;
    return { active: tokens.filter(live), ended: tokens.filter((token) => !live(token)) };
  });

  /** The tokens and the projects, asked at once; the page fails when either does. */
  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const [tokens, projects] = await Promise.all([
        this.api.get('/tokens', tokenListSchema),
        this.api.get('/projects', projectListSchema),
      ]);
      if (run !== this.run) return;
      if (!tokens.ok || !projects.ok) {
        this.failed.set(true);
        return;
      }
      this.failed.set(false);
      this.answer.set({
        mcpUrl: tokens.data.mcpUrl,
        oauthUrl: tokens.data.oauthUrl,
        public: tokens.data.public,
        mcpbUrl: tokens.data.mcpbUrl,
        tokens: tokens.data.items,
        // A project's own Ideas is reached through its project's limit and cannot be named in one (Ideas per project design, "Tokens"): left out, so a second "Dispatch" is never offered.
        projects: projects.data
          .filter(({ key }) => parentOf(ideasPlaces(this.session), key) === null)
          .map(({ id, key, name }) => ({ id, key, name })),
      });
    });
  }

  /** The tokens again (Check again, the window's focus), keeping the page as it is when the answer does not come. */
  refresh(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = this.run;
      const tokens = await this.api.get('/tokens', tokenListSchema);
      const answer = this.answer();
      if (!tokens.ok || !answer || run !== this.run) return;
      this.answer.set({
        ...answer,
        mcpUrl: tokens.data.mcpUrl,
        oauthUrl: tokens.data.oauthUrl,
        public: tokens.data.public,
        mcpbUrl: tokens.data.mcpbUrl,
        tokens: tokens.data.items,
      });
    });
  }

  /** Adds the new token on top of the list without a reload, and hands back the answer with its secret, which is not kept here. */
  create(input: CreateToken): Promise<CreateOutcome> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post('/tokens', input, createdTokenSchema);
      if (!result.ok) return { ok: false, error: result.error };
      const created = result.data.token;
      // A refresh may have brought it already (it landed on the server before this answer).
      this.change((tokens) => [created, ...tokens.filter((token) => token.id !== created.id)]);
      return { ok: true, created: result.data };
    });
  }

  /** Puts the answer in place of the token, which moves it to the ended ones. */
  revoke(id: string): Promise<{ ok: boolean }> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(`/tokens/${id}/revoke`, {}, tokenSchema);
      if (!result.ok) return { ok: false };
      this.change((tokens) => tokens.map((token) => (token.id === id ? result.data : token)));
      return { ok: true };
    });
  }

  /** A local change makes every load or refresh still on its way stale: its list was asked for before the change landed. */
  private change(edit: (tokens: readonly Token[]) => readonly Token[]): void {
    this.run++;
    const answer = this.answer();
    if (answer) this.answer.set({ ...answer, tokens: edit(answer.tokens) });
  }
}
