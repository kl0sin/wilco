import { Component, computed, inject, input, output, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AssistantKnown } from '../session/assistant';
import { AskRow } from '../ui/atoms/ask-row';
import { ButtonDirective } from '../ui/atoms/button';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';

/** The ways to a project's first issue under an empty Issues or Board (empty-states prototype, take A): New issue in ink (the header's New issue stays the page's one orange button; this is the same action), "or press C anywhere", then "Or ask your assistant" with one prompt to copy when the person has an assistant connected, or the way to connect one when not, and the one link the page projects. While it is not known whether an assistant is connected the place stays empty at its height, so nothing moves when the answer comes. Shown only to people who may create issues. */
@Component({
  selector: 'app-start-ways',
  imports: [AskRow, ButtonDirective, KeyCap, LinkDirective, RouterLink],
  template: `
    <div class="go">
      <button type="button" appButton="ink" size="md" (click)="add.emit()" i18n>New issue</button>
      <span class="or" i18n>or press <app-key-cap [key]="'C'" /> anywhere</span>
    </div>
    <div class="assist">
      @let connected = assistant.connected();
      @if (connected === true) {
        <p class="also" i18n>Or ask your assistant</p>
        <app-ask-row class="ask" [text]="ask()" />
      } @else if (connected === false) {
        <p class="also" i18n>Work from your assistant</p>
        <a appLink routerLink="/connect" i18n>Connect your assistant</a>
      }
    </div>
    <p class="link"><ng-content /></p>
  `,
  styles: `
    :host {
      --assist-min: calc(var(--lh-small) + var(--space-4) + var(--control-xl));
      display: flex;
      flex-direction: column;
      align-items: center;
      inline-size: 100%;
    }
    .go {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--space-12) var(--space-16);
    }
    .or {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      color: var(--text3);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .assist {
      display: flex;
      flex-direction: column;
      align-items: center;
      align-self: stretch;
      min-block-size: var(--assist-min);
      margin-block-start: var(--space-28);
    }
    .also {
      margin: 0 0 var(--space-4);
      color: var(--text3);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .ask {
      align-self: stretch;
    }
    .link {
      margin: var(--space-8) 0 0;
    }
    .link:empty {
      display: none;
    }
  `,
})
export class StartWays implements OnInit {
  /** The project's name, for the prompt to copy. */
  readonly name = input.required<string>();
  protected readonly ask = computed(
    () => $localize`Plan the first issues of ${this.name()}:name: with me`,
  );
  /** New issue was pressed: the page opens its header's dialog. */
  readonly add = output();
  protected readonly assistant = inject(AssistantKnown);

  ngOnInit(): void {
    this.assistant.ensure();
  }
}
