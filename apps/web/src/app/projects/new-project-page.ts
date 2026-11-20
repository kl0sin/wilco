import { Component, ElementRef, PendingTasks, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { createProjectSchema, type TemplateName } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ProjectsStore } from './projects.store';
import { suggestKey } from './suggest-key';

const KEY_RULE = $localize`Use 2 to 10 capital letters and digits, starting with a letter.`;
const NAME_RULE = $localize`Give the project a name of up to 100 characters.`;

@Component({
  selector: 'app-new-project-page',
  templateUrl: './new-project-page.html',
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 520px;
      margin-top: 16px;
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    label,
    legend {
      font-size: 13px;
      color: var(--text2);
    }
    fieldset {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .tile {
      display: flex;
      gap: 10px;
      padding: 14px 16px;
      cursor: pointer;
    }
    /* Not stretched to the tile's height, so its focus ring is a circle. */
    .tile input {
      align-self: flex-start;
    }
    .tile:has(input:checked) {
      box-shadow: inset 0 0 0 1.5px var(--ink);
    }
    .tile b {
      display: block;
      font-weight: 600;
      color: var(--text);
    }
    .tile span {
      color: var(--text2);
    }
    .said {
      margin: 0;
      min-height: 20px;
      font-size: 13px;
      color: var(--danger-text);
    }
    button {
      align-self: flex-start;
    }
  `,
})
export class NewProjectPage {
  private readonly store = inject(ProjectsStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly tasks = inject(PendingTasks);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');
  private readonly keyInput = viewChild.required<ElementRef<HTMLInputElement>>('keyInput');
  protected readonly name = signal('');
  protected readonly key = signal('');
  protected readonly template = signal<TemplateName>('software');
  protected readonly keyError = signal('');
  protected readonly nameError = signal('');
  /** A create is on its way: a second submit (a double click, Enter again) sends nothing. */
  protected readonly busy = signal(false);
  private keyEdited = false;

  protected typeName(value: string): void {
    this.name.set(value);
    this.nameError.set('');
    if (this.keyEdited) return;
    this.key.set(suggestKey(value) ?? '');
    this.keyError.set('');
  }

  protected typeKey(input: HTMLInputElement): void {
    this.keyEdited = true;
    this.keyError.set('');
    this.key.set(input.value.toUpperCase());
    if (input.value === this.key()) return;
    const { selectionStart, selectionEnd } = input;
    input.value = this.key();
    input.setSelectionRange(selectionStart, selectionEnd);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const parsed = createProjectSchema.safeParse({
      key: this.key(),
      name: this.name(),
      template: this.template(),
    });
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
      this.keyError.set(fields.has('key') ? KEY_RULE : '');
      this.nameError.set(fields.has('name') ? NAME_RULE : '');
      this.focusFirstError();
      return;
    }
    this.keyError.set('');
    this.nameError.set('');
    this.busy.set(true);
    this.tasks.run(async () => {
      try {
        const result = await this.store.create(parsed.data);
        if (result.ok) {
          this.toasts.dismiss();
          await this.router.navigateByUrl(`/projects/${result.data.key}`);
          return;
        }
        const { error } = result;
        if (error.code === 'project_key_taken')
          this.keyError.set($localize`This key is already used by another project.`);
        else if (error.fields?.['key'] || error.fields?.['name']) {
          if (error.fields['key']) this.keyError.set(KEY_RULE);
          if (error.fields['name']) this.nameError.set(NAME_RULE);
        } else if (result.status === 403)
          this.toasts.show($localize`Only Owners and Admins can create projects.`);
        else this.toasts.show($localize`The project could not be created. Try again.`);
        this.focusFirstError();
      } finally {
        this.busy.set(false);
      }
    });
  }

  /** In the order of the form; nothing moves when the toast explains it. */
  private focusFirstError(): void {
    if (this.nameError()) this.nameInput().nativeElement.focus();
    else if (this.keyError()) this.keyInput().nativeElement.focus();
  }
}
