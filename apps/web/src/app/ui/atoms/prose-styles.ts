import { InjectionToken, signal, type Signal } from '@angular/core';

let linked: Promise<void> | null = null;
const loaded = signal(false);

/** Links `prose.css` (rendered Markdown, `.prose`: built on its own and not injected, angular.json) once, so it is not in the initial styles; answers when it has loaded or failed, or after two seconds at most, so a stalled sheet never holds the text back. The editor's `linkStyles` calls it first, so `editor.css`, which builds on it, always comes after it in the document. */
export function linkProse(): Promise<void> {
  linked ??= new Promise<void>((done) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'prose.css';
    link.dataset['wlProse'] = '';
    link.onload = link.onerror = () => done();
    setTimeout(done, 2000);
    document.head.append(link);
  }).then(() => loaded.set(true));
  return linked;
}

/** Whether `prose.css` is in, linking it at the first ask: the parts that draw `.prose` (a description, a comment, a help article) stay hidden until it is, so their text never shows unstyled. Specs get true (test-providers.ts). */
export const PROSE_STYLES = new InjectionToken<Signal<boolean>>('prose.css is in', {
  providedIn: 'root',
  factory: () => {
    void linkProse();
    return loaded.asReadonly();
  },
});
