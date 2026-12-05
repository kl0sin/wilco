import { InjectionToken, signal, type Signal } from '@angular/core';

let linked: Promise<void> | null = null;
const loaded = signal(false);

/** Links `prose.css` (rendered Markdown, `.prose`: built on its own and not injected, angular.json) once, so it is not in the initial styles; answers when it has loaded or failed, or after two seconds at most, so a stalled sheet never holds the text back. A sheet that failed or has not come in those two seconds is taken away, so the next ask links it again. The editor's `linkStyles` calls it first, so `editor.css`, which builds on it, always comes after it in the document (a second try goes in before it). */
export function linkProse(): Promise<void> {
  linked ??= new Promise<void>((done) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'prose.css';
    link.dataset['wlProse'] = '';
    let settled = false;
    const end = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (!ok) {
        link.remove();
        linked = null;
      }
      done();
    };
    link.onload = () => end(true);
    link.onerror = () => end(false);
    setTimeout(() => end(false), 2000);
    document.head.insertBefore(link, document.head.querySelector('link[data-wl-editor]'));
  }).then(() => loaded.set(true));
  return linked;
}

/** Asks for `prose.css` and answers whether it is in: the parts that draw `.prose` (a description, a comment, a help article) call it as they are made and stay hidden until it is, so their text never shows unstyled. Each call asks again, so a sheet that failed is tried once more by the next part. Specs get true (test-providers.ts). */
export const PROSE_STYLES = new InjectionToken<() => Signal<boolean>>('prose.css is in', {
  providedIn: 'root',
  factory: () => () => {
    void linkProse();
    return loaded.asReadonly();
  },
});
