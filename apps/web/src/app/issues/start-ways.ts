import { Component, computed, inject, input, output, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AssistantKnown } from '../session/assistant';
import { AskRow } from '../ui/atoms/ask-row';
import { ButtonDirective } from '../ui/atoms/button';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';

/** The ways to a project's first issue under an empty Issues or Board (empty-states prototype, take A): New issue in ink (the header's New issue stays the page's one orange button; this is the same action), "or press C anywhere", then "Or ask your assistant" with one prompt to copy when the person has an assistant connected, or the way to connect one when not, and the one link the page projects. While it is not known whether an assistant is connected the place stays empty at the height of the taller way, so nothing moves when the answer comes; when the list cannot be read there is no place. Shown only to people who may create issues. */
@Component({
  selector: 'app-start-ways',
  imports: [AskRow, ButtonDirective, KeyCap, LinkDirective, RouterLink],
  template: `
    <div class="go">
      <button #go type="button" appButton="ink" size="md" (click)="add.emit(go)" i18n>
        New issue
      </button>
      <span class="or" i18n>or press <app-key-cap [key]="'C'" /> anywhere</span>
    </div>
    <!-- Both ways stand in one cell, the one not taken hidden, so the place keeps the taller one's height before and after the answer, at every width (a prompt that wraps included). A list that could not be read leaves no place. -->
    @let connected = assistant.connected();
    @if (!assistant.failed()) {
      <div class="assist">
        <div class="way" [class.off]="connected !== true">
          <p class="also" i18n>Or ask your assistant</p>
          <app-ask-row class="ask" [text]="ask()" />
        </div>
        <div class="way" [class.off]="connected !== false">
          <p class="also" i18n>Work from your assistant</p>
          <a appLink routerLink="/connect" i18n>Connect your assistant</a>
        </div>
      </div>
    }
    <p class="link"><ng-content /></p>
  `,
  styles: `
    :host {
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
    /* No key to press on a touch screen: the sentence goes whole, as the key cap does (flow fix review I2). */
    @media (hover: none) {
      .or {
        display: none;
      }
    }
    .assist {
      display: grid;
      align-self: stretch;
      margin-block-start: var(--space-28);
    }
    .way {
      grid-area: 1 / 1;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .off {
      visibility: hidden;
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
  /** New issue was pressed: the page opens its header's dialog, focus to come back to this button (on Escape or Cancel). */
  readonly add = output<HTMLElement>();
  protected readonly assistant = inject(AssistantKnown);

  ngOnInit(): void {
    this.assistant.ensure();
  }
}
