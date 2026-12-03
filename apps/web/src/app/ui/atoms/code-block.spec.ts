import { Clipboard } from '@angular/cdk/clipboard';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CodeBlock } from './code-block';

const LONG = `claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp --header "Authorization: Bearer wilco_${'0'.repeat(64)}"`;

@Component({
  imports: [CodeBlock],
  template: `
    <app-code-block
      [code]="code"
      [label]="label"
      [caption]="caption"
      prompt
      (copied)="copies = copies + 1"
    />
    <app-code-block [code]="config" [label]="configLabel" />
  `,
})
class Host {
  protected readonly code = LONG;
  protected readonly label = 'Claude Code command';
  protected readonly caption = 'Terminal';
  protected readonly config = '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"';
  protected readonly configLabel = 'Codex config';
  copies = 0;
}

async function render(works: boolean | boolean[] = true) {
  const answers = Array.isArray(works) ? [...works] : null;
  const copy = vi.fn(() => (answers ? (answers.shift() ?? false) : (works as boolean)));
  TestBed.configureTestingModule({ providers: [{ provide: Clipboard, useValue: { copy } }] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first, second] = [...el.querySelectorAll<HTMLElement>('app-code-block')];
  return { fixture, el, first, second, copy };
}

describe('CodeBlock', () => {
  it('is a labelled region whose code can be reached and scrolled with the keyboard', async () => {
    const { first } = await render();
    const region = first?.querySelector('[role="region"]');
    const pre = first?.querySelector('pre');
    expect([region?.getAttribute('aria-label'), pre?.getAttribute('tabindex')]).toEqual([
      'Claude Code command',
      '0',
    ]);
    expect(pre?.textContent).toContain('claude mcp add');
    expect(first?.textContent).toContain('Terminal');
  });

  it('copies its code, without the prompt, with a button named after it', async () => {
    const { first, copy } = await render();
    const button = first?.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Copy Claude Code command');
    button?.click();
    expect(copy).toHaveBeenCalledWith(LONG);
    expect(first?.querySelector('pre')?.textContent?.startsWith('$ ')).toBe(true);
  });

  it('says it copied only when the copy worked', async () => {
    const { fixture, first } = await render([false, true]);
    const button = first?.querySelector('button');
    button?.click();
    expect(fixture.componentInstance.copies).toBe(0);
    button?.click();
    expect(fixture.componentInstance.copies).toBe(1);
  });

  it('keeps a long line on one line inside itself, and several lines as they are', async () => {
    const { first, second } = await render();
    const pre = first?.querySelector('pre');
    // Scrolls inside itself, never the page (the e2e 390 px check measures it; jsdom has no layout, but it reads the rules).
    const style = pre ? getComputedStyle(pre) : null;
    expect([style?.whiteSpace, style?.overflowX]).toEqual(['pre', 'auto']);
    expect(second?.querySelector('pre')?.textContent).toBe(
      '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"',
    );
    expect(second?.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe(
      'Codex config',
    );
  });

  it('selects its code and says how to copy by hand when copying fails', async () => {
    const { fixture, second } = await render(false);
    second?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(second?.textContent).toContain(
      'Copy did not work. The text is selected: press Ctrl+C or ⌘C.',
    );
    expect(document.getSelection()?.toString()).toBe(
      '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"',
    );
  });

  it('selects its code and says how to copy by hand when a copy of it failed elsewhere, under its own caption icon', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Clipboard, useValue: { copy: () => true } }],
    });
    const fixture = TestBed.createComponent(CodeBlock);
    fixture.componentRef.setInput('code', 'Start FLT-501 in wilco');
    fixture.componentRef.setInput('label', 'line for assistant');
    fixture.componentRef.setInput('caption', 'Line for assistant');
    fixture.componentRef.setInput('captionIcon', 'copy');
    fixture.componentRef.setInput('selected', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(
      'Copy did not work. The text is selected: press Ctrl+C or ⌘C.',
    );
    expect(document.getSelection()?.toString()).toBe('Start FLT-501 in wilco');
    expect(el.querySelector('.caption')?.textContent?.trim()).toBe('Line for assistant');
  });

  it('takes the failure line away when a later copy works', async () => {
    const { fixture, second } = await render([false, true]);
    second?.querySelector('button')?.click();
    await fixture.whenStable();
    second?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(second?.textContent).toContain('Copied');
    expect(second?.textContent).not.toContain('Copy did not work');
  });
});
