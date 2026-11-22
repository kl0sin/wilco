import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icon } from '../atoms/icon';
import { InputDirective } from '../atoms/input';

/** The field at the top of a list that adds an issue with Enter (issue-list-c frame 02, backlog-c frames 01 and 03; plan 2A decision 28: the issue list and the backlog use it): a pill with the plus inside, named by its label, which is its placeholder too. It emits the trimmed title (nothing for a blank one, nothing while `busy`, when the page's add is on its way and the field says `aria-busy`), keeps what was typed until the page calls `clear` after a success, and holds a polite region under the field, out of the flow, for what the page says about the add ("Added FLT-12.", with the key as a link the page draws: a molecule imports no router), projected with the `quickAddSaid` attribute. The region stays in the page while it is empty, so the first sentence is said. Public `--quick-add-width` (320 px by default); under 640 it takes its container's width and the region its own line. */
@Component({
  selector: 'app-quick-add',
  imports: [Icon, InputDirective],
  template: `
    <label class="add">
      <app-icon name="plus" />
      <input
        #field
        appInput
        shape="pill"
        maxlength="255"
        autocomplete="off"
        [attr.aria-label]="label()"
        [attr.placeholder]="label()"
        [attr.aria-busy]="busy() || null"
        (keydown.enter)="send()"
      />
    </label>
    <p class="said" role="status"><ng-content select="[quickAddSaid]" /></p>
  `,
  styles: `
    /* Shrinks below the field's width when the head wraps at a narrow width, so the field stays inside the gutter. */
    :host {
      --quick-add-width: 320px;
      display: block;
      position: relative;
      min-inline-size: 0;
    }
    .add {
      position: relative;
      display: block;
      inline-size: var(--quick-add-width);
      max-inline-size: 100%;
      color: var(--text2);
    }
    .add app-icon {
      position: absolute;
      align-items: center;
      inset-block: 0;
      inset-inline-start: var(--space-14);
      margin-block: auto;
      pointer-events: none;
    }
    .add input {
      --input-pad-start: var(--space-36);
    }
    /* Under the field, out of the flow, so the field keeps its place; empty, it takes no room. */
    .said {
      position: absolute;
      inset-block-start: 100%;
      inset-inline-end: 0;
      margin-block-start: var(--space-6);
      margin-inline-end: var(--space-14);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      color: var(--text2);
    }
    @media (width < 640px) {
      :host,
      .add {
        inline-size: 100%;
      }
      .said {
        position: static;
        margin-inline-end: 0;
        text-align: end;
        white-space: normal;
      }
      /* Empty, it takes no room, yet stays a live region in the tree. */
      .said:empty {
        margin: 0;
      }
    }
  `,
})
export class QuickAdd {
  readonly label = input($localize`Add an issue, press Enter`);
  /** The page's add is on its way: Enter sends nothing more. */
  readonly busy = input(false);
  /** The trimmed title; a blank one is not emitted. */
  readonly add = output<string>();
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  /** Empties the field after a success, unless the person typed something else meanwhile (then `title` is not what it holds). */
  clear(title?: string): void {
    const field = this.field().nativeElement;
    if (title === undefined || field.value.trim() === title) field.value = '';
  }

  /** Puts focus in the field. */
  focus(): void {
    this.field().nativeElement.focus();
  }

  protected send(): void {
    const title = this.field().nativeElement.value.trim();
    if (title !== '' && !this.busy()) this.add.emit(title);
  }
}
