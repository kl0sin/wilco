import { Component, ElementRef, Injector, afterNextRender, inject, viewChild } from '@angular/core';
import { BeaconBackdrop } from '../ui/atoms/beacon-backdrop';
import { DevSignIn } from './dev-sign-in';
import { SignInFlow } from './sign-in-flow';
import { ButtonDirective } from '../ui/atoms/button';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Stage } from '../ui/layout/stage';

/** The sign-in page (signin mockup): the backdrop, the 440 card with the ways in this server offers (a loading placeholder until they arrive, a sentence and Try again when they could not be read, a plain sentence when there are none), and the footer. `SignInFlow` does the work; the page shows it and moves focus to the sentence after a failed attempt, so keyboard and screen reader users land on it. */
@Component({
  selector: 'app-sign-in-page',
  imports: [BeaconBackdrop, DevSignIn, ButtonDirective, PageHeader, PageState, Stage],
  providers: [SignInFlow],
  templateUrl: './sign-in-page.html',
  styles: `
    .card {
      --page-header-space: 0;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      inline-size: 100%;
      padding: var(--space-36) var(--space-36) var(--space-32);
    }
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
    footer {
      display: flex;
      justify-content: space-between;
      gap: var(--space-16);
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-28) var(--space-20) var(--space-24);
      }
    }
  `,
})
export class SignInPage {
  protected readonly flow = inject(SignInFlow);
  private readonly injector = inject(Injector);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
  protected readonly lead = this.flow.sessionEnded
    ? $localize`Your session ended. Sign in to continue.`
    : $localize`Use the account your organisation gave you.`;

  protected google(): void {
    this.focusSentenceAfter(this.flow.google());
  }

  protected retry(): void {
    this.focusSentenceAfter(this.flow.retry());
  }

  protected devSignIn({ email, name }: { email: string; name: string }): void {
    this.focusSentenceAfter(this.flow.devSignIn(email, name));
  }

  /** Once the attempt is over and failed, the sentence is rendered and focused. */
  private focusSentenceAfter(attempt: Promise<void>): void {
    void attempt.then(() => {
      if (!this.flow.sentence()) return;
      afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
    });
  }
}
