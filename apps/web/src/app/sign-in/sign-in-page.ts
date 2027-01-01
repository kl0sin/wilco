import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { DevSignIn } from './dev-sign-in';
import { LinkForm } from './link-form';
import { SignInFlow } from './sign-in-flow';
import { SignInFrame } from './sign-in-frame';
import { ButtonDirective } from '../ui/atoms/button';
import { focusHeading } from '../ui/atoms/focus-heading';
import { LinkDirective } from '../ui/atoms/link';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

/** The sign-in page (signin mockup; email-sign-in prototype, look A): the card with the ways in this server offers, the link by email first (a loading placeholder until they arrive, a sentence and Try again when they could not be read, a plain sentence when there are none), and in its place what comes of a link: "Check your email", an expired one, an address that may not sign in. `SignInFlow` does the work; the page shows it and moves focus to the sentence after a failed attempt, so keyboard and screen reader users land on it. */
@Component({
  selector: 'app-sign-in-page',
  imports: [
    ButtonDirective,
    DevSignIn,
    LinkDirective,
    LinkForm,
    PageHeader,
    PageState,
    SignInFrame,
  ],
  providers: [SignInFlow],
  templateUrl: './sign-in-page.html',
  styles: `
    .alert {
      margin-block-start: var(--space-16);
    }
    .again {
      align-self: flex-start;
      margin-block-start: var(--space-12);
    }
    .ways {
      display: flex;
      flex-direction: column;
      gap: var(--space-28);
      margin-block-start: var(--space-24);
    }
    .team {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    .or {
      margin: 0;
      text-align: center;
      color: var(--text3);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    /* No lead beside the title, so nothing to clip but the tail of its "y". */
    .whole {
      --page-header-text-overflow: visible;
    }
    .words {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      margin-block-start: var(--space-8);
      color: var(--text2);
    }
    .words p {
      margin: 0;
    }
    .words b {
      color: var(--text);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    .other {
      align-self: flex-start;
    }
    .other,
    .alone,
    .loading,
    .none {
      margin-block-start: var(--space-24);
    }
    .way {
      display: block;
      block-size: var(--control-xxl);
    }
    .none {
      margin-block-end: 0;
      color: var(--text2);
    }
    .provider {
      --button-height: var(--control-xxl);
      --button-font: var(--fs-emphasis);
      --button-gap: var(--space-12);
    }
    .provider img {
      display: block;
    }
  `,
})
export class SignInPage {
  protected readonly flow = inject(SignInFlow);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
  /** What the ways in are, in a sentence; nothing until the server has said which they are. */
  protected readonly lead = computed(() => {
    if (this.flow.sessionEnded) return $localize`Your session ended. Sign in to continue.`;
    if (this.flow.loading()) return '';
    return this.flow.methods().email
      ? $localize`We email you a link. No password.`
      : $localize`Sign in with your Google account.`;
  });

  protected emailLink(address: string): void {
    this.focusSentenceAfter(
      this.flow.emailLink(address).then(() => {
        if (this.flow.view() === 'sent') this.focusHeadingNext();
      }),
    );
  }

  /** "Use another address": the empty form. */
  protected another(): void {
    this.flow.another();
    this.focusHeadingNext();
  }

  protected google(): void {
    this.focusSentenceAfter(this.flow.google());
  }

  protected retry(): void {
    this.focusSentenceAfter(this.flow.retry());
  }

  protected devSignIn({ email, name }: { email: string; name: string }): void {
    this.focusSentenceAfter(this.flow.devSignIn(email, name));
  }

  /** What the card says now is new: its heading takes focus, so it is read out. */
  private focusHeadingNext(): void {
    afterNextRender(() => focusHeading(this.host), { injector: this.injector });
  }

  /** Once the attempt is over and failed, the sentence is rendered and focused. */
  private focusSentenceAfter(attempt: Promise<void>): void {
    void attempt.then(() => {
      if (!this.flow.sentence()) return;
      afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
    });
  }
}
