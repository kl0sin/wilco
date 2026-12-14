import { DOCUMENT } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import type {
  CreateInvitation,
  Invitation,
  OrganisationRole,
  UserListItem,
} from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { CopyButton } from '../ui/atoms/copy-button';
import { Face } from '../ui/atoms/face';
import { ResultSummary } from '../ui/atoms/result-summary';
import { Retry } from '../ui/atoms/retry';
import { SearchField } from '../ui/atoms/search-field';
import { Page } from '../ui/layout/page';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { PeopleStore, type PersonOutcome } from './people.store';
import { PersonRow } from './person-row';
import { PeopleTable, away } from './people-table';
import { NOW } from '../ui/format/now';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { rowActions } from './row-actions';
import { Enter } from '../ui/atoms/enter-leave';
import { InvitationsStore, type InviteOutcome } from './invitations.store';
import { InviteForm } from './invite-form';

/** The filter chips over People's table: who may need an Owner or Admin. */
type PeopleFilter = 'all' | 'no-assistant' | 'away' | 'disabled' | 'invited';

/** "Piotr is now an Admin.": one whole sentence per role, for translation. */
const NOW_A: Record<OrganisationRole, (name: string) => string> = {
  Owner: (name) => $localize`${name}:name: is now an Owner.`,
  Admin: (name) => $localize`${name}:name: is now an Admin.`,
  Member: (name) => $localize`${name}:name: is now a Member.`,
};

/** "tom.r@gmail.com invited as Admin.": one whole sentence per role, for translation. */
const INVITED_AS: Record<OrganisationRole, (email: string) => string> = {
  Owner: (email) => $localize`${email}:email: invited as Owner.`,
  Admin: (email) => $localize`${email}:email: invited as Admin.`,
  Member: (email) => $localize`${email}:email: invited as Member.`,
};

/** The people screen (people mockup; milestone 6 decisions 36 to 39): everyone in the organisation, found by name (and by email for Owners and Admins, who see emails), with `?q=` in the address. A container: it loads through `PeopleStore`, asks the confirm dialog where decision 39 says, toasts the outcome and reloads after a refusal; the rows are `PersonRow`s and only hide what the server would refuse (`rowActions`). */
@Component({
  selector: 'app-people-page',
  imports: [
    Enter,
    ButtonDirective,
    CopyButton,
    Face,
    InviteForm,
    Page,
    PageHeader,
    PageState,
    PeopleTable,
    PersonRow,
    ResultSummary,
    SearchField,
  ],
  providers: [PeopleStore, InvitationsStore],
  templateUrl: './people-page.html',
  styles: `
    .join {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-8) var(--space-12);
    }
    .join p {
      margin: 0;
    }
    .address {
      color: var(--text);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    app-search-field {
      --people-search-width: 320px;
      inline-size: var(--people-search-width);
      max-inline-size: 100%;
    }
    .find {
      display: contents;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
    }
    /* Nobody matches: a quiet frame with three faded faces, the sentence and Clear search (people mockup frame 08). */
    .nobody {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-16);
      padding: var(--space-40) var(--space-24);
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
      text-align: center;
      font-size: var(--fs-lead);
      line-height: var(--lh-lead);
      color: var(--text);
    }
    .nobody p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .faces {
      --people-faces-overlap: -8px;
      display: flex;
      opacity: 0.5;
    }
    .faces app-face + app-face {
      margin-inline-start: var(--people-faces-overlap);
    }
    .placeholder .wl-skeleton {
      block-size: var(--space-40);
      margin: var(--space-16) var(--space-24);
    }
    @media (width < 640px) {
      app-search-field {
        --people-search-width: 100%;
      }
    }
  `,
})
export class PeoplePage {
  protected readonly store = inject(PeopleStore);
  protected readonly invitations = inject(InvitationsStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly retry = new Retry();

  /** The search in the address (`?q=`); a repeated one counts its first value. */
  readonly q = toSignal(
    inject(ActivatedRoute).queryParams.pipe(
      map((values) => [values['q'] as string | string[] | undefined].flat()[0]),
    ),
    { requireSync: true },
  );
  protected readonly query = linkedSignal(() => this.q() ?? '');
  private readonly field = viewChild(SearchField);

  private readonly location = inject(DOCUMENT).location;
  /** Copied whole; shown without the scheme, as people say it. */
  protected readonly signInUrl = `${this.location.origin}/sign-in`;
  protected readonly signInAddress = `${this.location.host}/sign-in`;

  protected readonly me = this.session.person;
  /** Owners and Admins manage people: the lead, emails and the controls are theirs (decision 38). */
  protected readonly manages = computed(() => {
    const role = this.session.role();
    return role === 'Owner' || role === 'Admin';
  });
  private readonly activeOwners = computed(
    () =>
      this.store
        .people()
        .filter((person) => person.organisationRole === 'Owner' && person.disabledAt === null)
        .length,
  );
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** People and, for an Owner or Admin, the invitations: the page waits for both and says it once when either fails. */
  protected readonly state = computed<'loading' | 'ready' | 'failed'>(() => {
    const states = [this.store.state(), ...(this.manages() ? [this.invitations.state()] : [])];
    if (states.includes('failed')) return 'failed';
    return states.includes('loading') ? 'loading' : 'ready';
  });
  /** The allowed domains, as one phrase: "example.com and example.org". */
  protected readonly domains = computed(() =>
    new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(this.invitations.domains()),
  );
  protected readonly chips: readonly { key: PeopleFilter; label: string }[] = [
    { key: 'all', label: $localize`Everyone` },
    { key: 'no-assistant', label: $localize`No assistant yet` },
    { key: 'away', label: $localize`Not seen for 2 weeks` },
    { key: 'disabled', label: $localize`Disabled` },
    { key: 'invited', label: $localize`Invited` },
  ];
  protected readonly filter = signal<PeopleFilter>('all');
  private readonly kept = computed(() => {
    const now = this.now();
    const tests: Record<PeopleFilter, (person: UserListItem) => boolean> = {
      all: () => true,
      'no-assistant': (person) => !person.assistant && person.disabledAt === null,
      away: (person) => away(person, now) && person.disabledAt === null,
      disabled: (person) => person.disabledAt !== null,
      invited: () => false,
    };
    return this.manages() ? tests[this.filter()] : tests.all;
  });
  protected readonly shown = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const kept = this.store.people().filter(this.kept());
    if (!query) return kept;
    return kept.filter((person) =>
      [person.name, person.email ?? ''].some((text) => text.toLocaleLowerCase().includes(query)),
    );
  });
  /** The open invitations an Owner or Admin sees, under Everyone and Invited only (they are nobody yet who could lack an assistant or be away), found by address. */
  protected readonly invited = computed(() => {
    if (!this.manages() || !['all', 'invited'].includes(this.filter())) return [];
    const query = this.query().trim().toLocaleLowerCase();
    return this.invitations
      .invitations()
      .filter((invitation) => invitation.email.toLocaleLowerCase().includes(query));
  });
  /** A chip that keeps nobody, search or not, says so in a whole sentence; empty while the chip keeps someone, so a search that matches none of them says that instead. */
  protected readonly nobodyIn = computed(() => {
    const filter = this.manages() ? this.filter() : 'all';
    const anyone =
      filter === 'invited'
        ? this.invitations.invitations().length > 0
        : this.store.people().some(this.kept());
    return anyone
      ? ''
      : {
          all: '',
          'no-assistant': $localize`Everyone has connected an assistant.`,
          away: $localize`Everyone was here in the last two weeks.`,
          disabled: $localize`Nobody is disabled.`,
          invited: $localize`Nobody is invited.`,
        }[filter];
  });
  /** For screen readers only (people mockup frame 08): what the list shows now, never how many. */
  protected readonly summary = computed(() => {
    const query = this.query().trim();
    if (!query || this.state() !== 'ready') return null;
    return this.shown().length || this.invited().length
      ? $localize`Showing people matching ${query}:query:`
      : $localize`Nobody matches “${query}:query:”.`;
  });

  /** The roles an Owner or Admin may invite with, as People's role menu gives them. */
  protected readonly inviteRoles = computed<readonly OrganisationRole[]>(() =>
    this.session.role() === 'Owner' ? ['Member', 'Admin', 'Owner'] : ['Member', 'Admin'],
  );
  protected readonly inviting = signal(false);
  protected readonly refusal = signal<string | null>(null);
  private readonly inviteButton = viewChild<ElementRef<HTMLButtonElement>>('inviteButton');
  private readonly inviteForm = viewChild(InviteForm);
  /** Only an Owner cancels an Owner's invitation, as only an Owner changes an Owner. */
  protected readonly cancellable = (invitation: Invitation) =>
    invitation.role !== 'Owner' || this.session.role() === 'Owner';
  /** Every id a change is on its way for: people and invitations. */
  protected readonly busy = computed(
    () => new Set([...this.store.busy(), ...this.invitations.busy()]) as ReadonlySet<string>,
  );

  constructor() {
    void this.store.load();
    // Read whenever the viewer becomes an Owner or Admin, the first time included; a Member never asks.
    effect(() => {
      if (this.manages()) untracked(() => void this.invitations.load());
    });
  }

  protected readonly actionsFor = (person: UserListItem) => {
    const me = this.me();
    const role = this.session.role();
    return rowActions({ id: me?.id ?? '', role: role ?? 'Member' }, person, this.activeOwners());
  };

  protected search(query: string): void {
    this.query.set(query);
    void this.router.navigate([], {
      queryParams: { q: query || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Clear search goes away with the empty result: focus goes back to the field. */
  protected clearSearch(): void {
    this.search('');
    this.field()?.focus();
  }

  protected tryAgain(): void {
    void this.retry.again(() =>
      Promise.all([this.store.load(), ...(this.manages() ? [this.invitations.load()] : [])]),
    );
  }

  protected toggleInvite(): void {
    if (this.inviting()) this.closeInvite();
    else {
      this.refusal.set(null);
      this.inviting.set(true);
      afterNextRender(() => this.inviteForm()?.focus(), { injector: this.injector });
    }
  }

  /** Cancel, Escape or a sent invitation: the line closes and focus goes back to Invite. */
  protected closeInvite(): void {
    this.inviting.set(false);
    afterNextRender(() => this.inviteButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async invite(body: CreateInvitation): Promise<void> {
    this.refusal.set(null);
    const outcome = await this.invitations.invite(body);
    if (outcome.ok) {
      this.closeInvite();
      this.toasts.show(INVITED_AS[body.role](body.email), 'done');
      return;
    }
    this.refusal.set(this.inviteRefusal(outcome, body.email));
    this.inviteForm()?.refused();
  }

  protected async cancelInvitation(invitation: Invitation): Promise<void> {
    const email = invitation.email;
    const outcome = await this.invitations.cancel(invitation.id);
    if (outcome.ok) {
      this.toasts.show($localize`The invitation of ${email}:email: is cancelled.`, 'done');
      refocusAfterRender(this.injector, this.host);
      return;
    }
    const messages: Record<typeof outcome.reason, string> = {
      forbidden: $localize`You can no longer do this. Your role may have changed.`,
      gone: $localize`This invitation is no longer open.`,
      failed: $localize`Could not cancel the invitation of ${email}:email:. Try again.`,
    };
    this.toasts.show(messages[outcome.reason]);
    // Gone: the person may have signed in meanwhile, so the people are read again too.
    if (outcome.reason !== 'failed')
      await Promise.all([this.invitations.load(), this.store.load()]);
  }

  private inviteRefusal(outcome: Extract<InviteOutcome, { ok: false }>, email: string): string {
    return {
      already_invited: $localize`${email}:email: is already invited.`,
      already_member: $localize`${email}:email: is already in wilco.`,
      disabled_member: $localize`${email}:email: is disabled. Enable them instead.`,
      forbidden: $localize`You can no longer do this. Your role may have changed.`,
      failed: $localize`Could not invite ${email}:email:. Try again.`,
    }[outcome.reason];
  }

  protected async changeRole(person: UserListItem, role: OrganisationRole): Promise<void> {
    const question = this.roleQuestion(person, role);
    if (question && !(await this.confirm.confirm(question))) return;
    const outcome = await this.store.changeRole(person.id, role);
    if (outcome.ok) {
      this.toasts.show(NOW_A[role](person.name), 'done');
      // Nobody else refreshes the session after a 200: the top bar and the rows follow the new role.
      if (person.id === this.me()?.id) {
        await this.session.refresh();
        await this.store.load();
        // The role select may have become a badge under the focus.
        refocusAfterRender(this.injector, this.host);
      }
      return;
    }
    await this.refused(
      outcome,
      $localize`Could not change ${person.name}:name:’s role. Try again.`,
    );
  }

  protected async disable(person: UserListItem): Promise<void> {
    const name = person.name;
    const yes = await this.confirm.confirm({
      heading: $localize`Disable ${name}:name:?`,
      body: $localize`${name}:name: is signed out everywhere at once, and every assistant token ${name}:name: made stops working. Their issues and history stay as they are. You can enable ${name}:name: again later, but the tokens stay revoked.`,
      action: $localize`Disable ${name}:name:`,
      tone: 'danger',
    });
    if (!yes) return;
    const outcome = await this.store.disable(person.id);
    if (outcome.ok) this.toasts.show($localize`${name}:name: can no longer sign in.`, 'done');
    else await this.refused(outcome, $localize`Could not disable ${name}:name:. Try again.`);
  }

  protected async enable(person: UserListItem): Promise<void> {
    const name = person.name;
    const outcome = await this.store.enable(person.id);
    if (outcome.ok)
      this.toasts.show(
        $localize`${name}:name: can sign in again. Their old assistant tokens stay revoked.`,
        'done',
      );
    else await this.refused(outcome, $localize`Could not enable ${name}:name:. Try again.`);
  }

  /** R2 3.12: the rule or the change that beat this one is shown by reading the list again; a failure on the way keeps the row as it was. A 403 has refreshed the session already (ApiClient). */
  private async refused(
    outcome: Extract<PersonOutcome, { ok: false }>,
    failed: string,
  ): Promise<void> {
    const messages: Record<typeof outcome.reason, string> = {
      last_owner: $localize`The organisation must keep one active Owner.`,
      forbidden: $localize`You can no longer do this. Your role may have changed.`,
      gone: $localize`This person is no longer in the list.`,
      failed,
    };
    this.toasts.show(messages[outcome.reason]);
    if (outcome.reason !== 'failed') await this.store.load();
  }

  /** Decision 39: promoting to Owner, lowering another Owner and lowering yourself are asked; Admin and Member changes of someone else are not. */
  private roleQuestion(person: UserListItem, role: OrganisationRole): ConfirmRequest | null {
    const name = person.name;
    const from = person.organisationRole;
    if (person.id === this.me()?.id) {
      if (role === 'Admin')
        return {
          heading: $localize`Make yourself an Admin?`,
          body: $localize`You will no longer be able to name Owners or change organisation settings. Only another Owner can make you an Owner again.`,
          action: $localize`Make me an Admin`,
          tone: 'danger',
        };
      if (role === 'Member')
        return {
          heading: $localize`Make yourself a Member?`,
          body: $localize`You will no longer be able to manage people or create projects. Only an Owner or an Admin can give the role back. Project roles given to you stay.`,
          action: $localize`Make me a Member`,
          tone: 'danger',
        };
      return null;
    }
    if (role === 'Owner')
      return {
        heading: $localize`Make ${name}:name: an Owner?`,
        body: $localize`Owners can do everything, including changing your role and disabling you.`,
        action: $localize`Make ${name}:name: an Owner`,
        tone: 'default',
      };
    if (from !== 'Owner') return null;
    return role === 'Admin'
      ? {
          heading: $localize`Make ${name}:name: an Admin?`,
          body: $localize`${name}:name: will no longer be able to name Owners or change organisation settings. Project roles given to ${name}:name: stay.`,
          action: $localize`Make ${name}:name: an Admin`,
          tone: 'default',
        }
      : {
          heading: $localize`Make ${name}:name: a Member?`,
          body: $localize`${name}:name: will no longer be able to manage people or create projects. Project roles given to ${name}:name: stay.`,
          action: $localize`Make ${name}:name: a Member`,
          tone: 'default',
        };
  }
}
