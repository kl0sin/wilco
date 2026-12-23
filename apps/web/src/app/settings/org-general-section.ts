import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Organisation, UpdateOrganisation } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { PageState } from '../ui/molecules/page-state';
import { SaveBar } from '../ui/molecules/save-bar';
import { OrganisationStore } from './organisation.store';
import { OrgVersionSection } from './org-version-section';
import { CONFLICT, nameErrorText, refusalText } from './refusals';
import {
  BROWSER_ZONE,
  browserZones,
  dayIn,
  longDay,
  zoneChange,
  zoneOptions,
  placeOf,
  type ZoneOption,
} from './time-zones';
import { askToLeave, warnBeforeUnload, type HasDraft } from './unsaved';
import { ZoneSelect } from './zone-select';
import { Enter } from '../ui/atoms/enter-leave';

type Field = 'name' | 'timeZone';

/** How often the times in the picker and under it move on. */
const TICK = 30_000;

/** The organisation's name and time zone (org-settings prototype, variant B), edited as a draft with the save bar as the project's General is: the draft keeps the fields the person touched, every other one follows each answer and reload, and Save sends only touched fields that differ. The zone is chosen from every IANA zone the browser knows (a searchable select: a city, a region or an offset such as +5:30), the person's own zone first and one click away under the field, each with its offset and the time there now. Before a save the section says what the new zone does to the days. Owners only (`updateSettings`); for everyone else a definition list. */
@Component({
  selector: 'app-org-general-section',
  imports: [
    Enter,
    FormField,
    InputDirective,
    LinkDirective,
    OrgVersionSection,
    PageState,
    SaveBar,
    ZoneSelect,
  ],
  providers: [OrganisationStore],
  templateUrl: './org-general-section.html',
  styleUrl: './org-general-section.css',
})
export class OrgGeneralSection implements HasDraft {
  protected readonly store = inject(OrganisationStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly locale = inject(LOCALE_ID);
  private readonly now = inject(NOW);
  private readonly browser = inject(BROWSER_ZONE);
  private readonly known = browserZones(this.browser);
  private readonly nameField = viewChild<FormField>('nameField');
  private readonly zoneField = viewChild<FormField>('zoneField');
  protected readonly retry = new Retry();

  protected readonly editable = computed(() => this.session.can('updateSettings', 'Organisation'));
  protected readonly name = signal('');
  protected readonly zone = signal('UTC');
  private readonly touched = signal<ReadonlySet<Field>>(new Set());
  protected readonly saved = signal(false);
  protected readonly nameError = signal<string | null>(null);
  protected readonly zoneError = signal<string | null>(null);
  /** The moment the times are shown for; it moves on every half minute. */
  private readonly clock = signal(this.now());

  protected readonly zones = computed(() =>
    zoneOptions(
      this.clock(),
      this.known,
      { browser: this.browser, saved: this.store.organisation()?.timeZone ?? 'UTC' },
      this.locale,
    ),
  );
  private readonly byId = computed(() => new Map(this.zones().map((zone) => [zone.value, zone])));
  protected readonly chosen = computed(() => this.byId().get(this.zone()) ?? null);
  protected readonly savedZone = computed(
    () => this.byId().get(this.store.organisation()?.timeZone ?? 'UTC') ?? null,
  );
  /** The person's own zone, offered under the field while another is chosen. */
  protected readonly suggestion = computed(() => {
    const mine = this.browser === null ? undefined : this.byId().get(this.browser);
    return mine && mine.value !== this.zone() ? mine : null;
  });
  protected readonly zoneHint = computed(() => {
    const saved = this.savedZone();
    if (!saved) return '';
    if (saved.value !== this.zone()) return $localize`Saved: ${this.place(saved)}:zone:.`;
    return $localize`Today in the organisation is ${this.today(saved.value)}:day:.`;
  });
  /** What the zone chosen does to the days, while it is not the saved one. */
  protected readonly change = computed(() => {
    const saved = this.store.organisation()?.timeZone;
    if (!saved || saved === this.zone()) return null;
    return zoneChange(saved, this.zone(), this.clock(), this.locale);
  });
  readonly dirty = computed(() => {
    const organisation = this.store.organisation();
    return !!organisation && Object.keys(this.changes(organisation)).length > 0;
  });

  constructor() {
    void this.store.load();
    effect(() => {
      const organisation = this.store.organisation();
      if (organisation) untracked(() => this.reseed(organisation));
    });
    warnBeforeUnload(this.dirty);
    const tick = setInterval(() => this.clock.set(this.now()), TICK);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  canLeave(): boolean | Promise<boolean> {
    return askToLeave(this.confirm, this.dirty(), this.store.busy());
  }

  protected readonly place = placeOf;

  /** "Wednesday, November 25, 07:00 there now", for the read-only list. */
  protected todayThere(zone: ZoneOption): string {
    return $localize`Today in the organisation is ${this.today(zone.value)}:day:, ${zone.time}:time: there now.`;
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  protected edit(field: Field, value: string): void {
    if (field === 'name') {
      this.name.set(value);
      this.nameError.set(null);
    } else {
      this.zone.set(value);
      this.zoneError.set(null);
    }
    this.touched.update((fields) => new Set(fields).add(field));
    this.saved.set(false);
  }

  /** The person's own zone in one click: the button goes with the choice, so focus goes to the picker that now shows it. */
  protected useMine(zone: string): void {
    this.edit('timeZone', zone);
    this.zoneField()?.focus();
  }

  protected async save(): Promise<void> {
    const organisation = this.store.organisation();
    if (!organisation || this.store.busy()) return;
    const changes = this.changes(organisation);
    if (!Object.keys(changes).length) return;
    if (changes.name !== undefined && !changes.name) {
      this.nameError.set($localize`Enter a name.`);
      this.nameField()?.focus();
      return;
    }
    const outcome = await this.store.change(changes);
    if (outcome.ok) {
      // A conflict said before this save is answered now.
      if (this.toasts.message() === CONFLICT) this.toasts.dismiss();
      this.touched.set(new Set());
      const shown = this.store.organisation();
      if (shown) this.reseed(shown);
      this.saved.set(true);
      return;
    }
    if (outcome.reason === 'invalid') {
      const { name, timeZone } = outcome.fields;
      if (name) this.nameError.set(nameErrorText(name));
      if (timeZone)
        this.zoneError.set(
          $localize`wilco cannot count days in this time zone. Choose another one.`,
        );
      if (name) this.nameField()?.focus();
      else if (timeZone) this.zoneField()?.focus();
      else this.toasts.show($localize`Your changes were not saved. Try again.`);
      return;
    }
    const words = refusalText(outcome, {
      failed: $localize`Your changes were not saved. Try again.`,
    });
    if (words) this.toasts.show(words);
    if (outcome.reason === 'forbidden') {
      // The person's role changed: the form goes, and focus goes to the page's h1.
      await this.session.refresh();
      refocusAfterRender(this.injector, this.host);
    }
  }

  protected discard(): void {
    this.touched.set(new Set());
    this.nameError.set(null);
    this.zoneError.set(null);
    this.saved.set(false);
    const organisation = this.store.organisation();
    if (organisation) this.reseed(organisation);
    // The save bar and its Discard are gone: the first field takes the focus.
    this.nameField()?.focus();
  }

  private today(zone: string): string {
    return longDay(dayIn(zone, this.clock()), this.locale);
  }

  /** Only touched fields that differ from what is stored; the server trims, so a space more is no change. */
  private changes(organisation: Organisation): Omit<UpdateOrganisation, 'version'> {
    const touched = this.touched();
    const changes: Omit<UpdateOrganisation, 'version'> = {};
    const name = this.name().trim();
    if (touched.has('name') && name !== organisation.name) changes.name = name;
    if (touched.has('timeZone') && this.zone() !== organisation.timeZone)
      changes.timeZone = this.zone();
    return changes;
  }

  private reseed(organisation: Organisation): void {
    const touched = this.touched();
    if (!touched.has('name')) this.name.set(organisation.name);
    if (!touched.has('timeZone')) this.zone.set(organisation.timeZone);
  }
}
