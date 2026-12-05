import {
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { ProjectMember, ProjectRole, UserListItem } from '@wilco/contracts';
import { ideasRedirect } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Select, type SelectOption } from '../ui/molecules/select';
import { MemberRow } from './member-row';
import { MembersStore, mayAddTo, type MemberOutcome } from './members.store';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { ROLE_NAMES } from './role-names';

/** "Piotr is now a Viewer of Secret.": one whole sentence per role, for translation. */
const NOW_A: Record<ProjectRole, (name: string, project: string) => string> = {
  Admin: (name, project) => $localize`${name}:name: is now an Admin of ${project}:project:.`,
  Member: (name, project) => $localize`${name}:name: is now a Member of ${project}:project:.`,
  Viewer: (name, project) => $localize`${name}:name: is now a Viewer of ${project}:project:.`,
};
const ROLES: readonly ProjectRole[] = ['Admin', 'Member', 'Viewer'];

/** A project's members screen (people-members mockup; milestone 6 decision 40): who holds a role in the project. Its Admins change roles, remove people and add them through one inline row; everyone else reads. A container: it loads through `MembersStore`, asks the confirm dialog when a removal ends someone's access or an Admin lowers their own role, toasts the outcome, and after a change of the caller's own role reads the project again so the controls follow it. */
@Component({
  selector: 'app-members-page',
  imports: [
    RouterLink,
    ButtonDirective,
    LinkDirective,
    Page,
    PageHeader,
    PageState,
    Select,
    MemberRow,
  ],
  providers: [MembersStore],
  templateUrl: './members-page.html',
  styles: `
    /* Nobody holds a role yet (the last one removed): one quiet framed line where the list was (app-designed). */
    .nobody {
      margin: 0;
      padding: var(--space-16) var(--space-24);
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    /* Add person: one row under the list, framed like the empty state (people-members mockup frame 01). */
    .add {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-16);
      margin-block-start: var(--space-16);
      padding: var(--space-16) var(--space-24);
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
    }
    .add b {
      font-weight: var(--fw-strong);
    }
    .controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-12);
    }
    .person {
      --select-width: 300px;
    }
    .give {
      --select-width: 200px;
    }
    @media (width < 640px) {
      .add {
        padding: var(--space-16);
      }
      .add b,
      .controls,
      .person,
      .give {
        inline-size: 100%;
      }
      .person,
      .give {
        --select-width: 100%;
      }
      .controls button {
        flex: 1;
      }
    }
  `,
})
export class MembersPage {
  protected readonly store = inject(MembersStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly retry = new Retry();
  private readonly personSelect = viewChild<Select<string | null>>('person');

  /** The project's key in the address. */
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );

  protected readonly me = this.session.person;
  protected readonly administers = computed(() => this.store.project()?.role === 'Admin');
  /** Adds people: the project's Admins, and on the Ideas board everyone on it (a Member), who adds Members only (ideas design, "Permissions and visibility"). */
  protected readonly mayAdd = computed(() => mayAddTo(this.store.project()));
  protected readonly roleOptions: readonly SelectOption<ProjectRole>[] = ROLES.map((value) => ({
    value,
    label: ROLE_NAMES[value],
  }));

  /** The picker: active people who are not members yet; two of the same name are told apart by their place in the list, " (1)", " (2)". */
  protected readonly candidates = computed<readonly SelectOption<string | null>[]>(() => {
    const members = new Set(this.store.members().map((row) => row.person.id));
    const people = this.store
      .people()
      .filter((person) => person.disabledAt === null && !members.has(person.id));
    const counts = new Map<string, number>();
    for (const person of people) counts.set(person.name, (counts.get(person.name) ?? 0) + 1);
    const seen = new Map<string, number>();
    return people.map((person) => {
      const twins = counts.get(person.name) ?? 1;
      const nth = (seen.get(person.name) ?? 0) + 1;
      seen.set(person.name, nth);
      const label = twins > 1 ? $localize`${person.name}:name: (${nth}:place:)` : person.name;
      return {
        value: person.id,
        label,
        person: { id: person.id, name: person.name, image: person.image },
      };
    });
  });
  protected readonly candidate = signal<string | null>(null);
  protected readonly giveRole = signal<ProjectRole>('Viewer');
  /** The role an add starts at: Member on the Ideas board, where everyone already reads, else Viewer. */
  private readonly firstRole = (): ProjectRole =>
    this.store.project()?.kind === 'ideas' ? 'Member' : 'Viewer';
  protected readonly adding = signal(false);
  /** What the picker says while it offers nobody: the people may still be on their way, or could not be read. */
  protected readonly nobodyToAdd = computed(() => {
    switch (this.store.peopleState()) {
      case 'loading':
        return $localize`Loading people…`;
      case 'failed':
        return $localize`The people to add could not be loaded.`;
      default:
        return $localize`Everyone is already a member.`;
    }
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // A project's own Ideas has no people of its own: its project's Members (Ideas per project design, "The Ideas' own key").
        const elsewhere = ideasRedirect(this.session, key, 'members');
        if (elsewhere) {
          void this.router.navigateByUrl(elsewhere, { replaceUrl: true });
          return;
        }
        this.retry.forget();
        // A person chosen for another project is not this one's to add.
        this.candidate.set(null);
        this.giveRole.set('Viewer');
        void this.store.load(key).then(() => this.giveRole.set(this.firstRole()));
      });
    });
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }

  /** Decision 10 of the plan, as the server decides it: a private project, and someone who is not an organisation Owner or Admin. Someone the people list does not hold is taken to lose access, so the question is asked rather than skipped. */
  protected endsAccess(member: ProjectMember): boolean {
    if (this.store.project()?.visibility !== 'private') return false;
    const role = this.organisationRoleOf(member.person.id);
    return role !== 'Owner' && role !== 'Admin';
  }

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const id = this.candidate();
    const project = this.store.project();
    if (id === null || !project || this.adding()) return;
    const person = this.store.people().find((each) => each.id === id);
    const name = person?.name ?? '';
    const role = this.administers() ? this.giveRole() : 'Member';
    this.adding.set(true);
    const outcome = await this.store.put(id, role);
    this.adding.set(false);
    if (outcome.ok) {
      this.toasts.show(NOW_A[role](name, project.name), 'done');
      this.candidate.set(null);
      this.giveRole.set(this.firstRole());
      // Add is disabled again while it has the focus: the picker, empty again, takes it for the next person.
      this.personSelect()?.focus();
      return;
    }
    if (outcome.reason === 'unknown') {
      this.toasts.show($localize`${name}:name: cannot be added. They may have been disabled.`);
      this.candidate.set(null);
      await this.store.loadPeople();
      return;
    }
    await this.refused(outcome, $localize`Could not add ${name}:name:. Try again.`);
  }

  protected async changeRole(member: ProjectMember, role: ProjectRole): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    const self = member.person.id === this.me()?.id;
    // An organisation Owner or Admin administers every project whatever their binding says: lowering it ends nothing, so nothing is asked.
    if (self && member.role === 'Admin' && this.session.role() === 'Member') {
      const yes = await this.confirm.confirm(
        role === 'Member'
          ? {
              heading: $localize`Make yourself a Member of ${project.name}:project:?`,
              body: $localize`You will no longer be able to manage its members.`,
              action: $localize`Make me a Member`,
              tone: 'danger',
            }
          : {
              heading: $localize`Make yourself a Viewer of ${project.name}:project:?`,
              body: $localize`You will no longer be able to manage its members.`,
              action: $localize`Make me a Viewer`,
              tone: 'danger',
            },
      );
      if (!yes) return;
    }
    const outcome = await this.store.put(member.person.id, role);
    if (!outcome.ok) {
      await this.refused(
        outcome,
        $localize`Could not change ${member.person.name}:name:’s role. Try again.`,
      );
      return;
    }
    this.toasts.show(NOW_A[role](member.person.name, project.name), 'done');
    if (self) {
      await this.store.load(this.key());
      // The role select may have become a badge under the focus.
      refocusAfterRender(this.injector, this.host);
    }
  }

  protected async remove(member: ProjectMember): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    const self = member.person.id === this.me()?.id;
    const ends = this.endsAccess(member);
    if (ends && !(await this.confirm.confirm(this.removal(member, project.name, self)))) return;
    const index = this.store.members().findIndex((each) => each.person.id === member.person.id);
    const outcome = await this.store.remove(member.person.id);
    if (!outcome.ok) {
      await this.refused(
        outcome,
        $localize`Could not remove ${member.person.name}:name:. Try again.`,
      );
      return;
    }
    if (self && ends) {
      this.toasts.show($localize`You are no longer a member of ${project.name}:project:.`, 'done');
      await this.router.navigateByUrl('/');
      return;
    }
    this.toasts.show(
      $localize`${member.person.name}:name: is no longer a member of ${project.name}:project:.`,
      'done',
    );
    if (self) await this.store.load(this.key());
    // The row and its More are gone: the next row's More takes the focus, the previous one's after the last row, the heading when nobody is left.
    refocusAfterRender(this.injector, this.host, () => {
      const rows = this.host.querySelectorAll('ul.wl-list > li');
      const row = rows[index] ?? rows[index - 1];
      return row?.querySelector<HTMLElement>('.more button') ?? null;
    });
  }

  private removal(member: ProjectMember, project: string, self: boolean): ConfirmRequest {
    const name = member.person.name;
    return self
      ? {
          heading: $localize`Remove yourself from ${project}:project:?`,
          body: $localize`You will no longer see ${project}:project:.`,
          action: $localize`Remove me`,
          tone: 'danger',
        }
      : {
          heading: $localize`Remove ${name}:name: from ${project}:project:?`,
          body: $localize`${name}:name: will no longer see ${project}:project: or its issues. Assistant tokens limited to ${project}:project: stop working.`,
          action: $localize`Remove ${name}:name:`,
          tone: 'danger',
        };
  }

  private organisationRoleOf(id: string): UserListItem['organisationRole'] | null {
    return this.store.people().find((person) => person.id === id)?.organisationRole ?? null;
  }

  /** A 403 has refreshed the session already (ApiClient): the page reads the project again, whose role now hides what the caller may no longer do; a missing project shows the missing state; a failure on the way keeps everything as it was. */
  private async refused(
    outcome: Extract<MemberOutcome, { ok: false }>,
    failed: string,
  ): Promise<void> {
    if (outcome.reason === 'forbidden')
      this.toasts.show($localize`You can no longer do this. Your role may have changed.`);
    else if (outcome.reason !== 'missing') this.toasts.show(failed);
    if (outcome.reason === 'forbidden' || outcome.reason === 'missing')
      await this.store.load(this.key());
  }
}
