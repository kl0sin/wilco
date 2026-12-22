import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WholeKeys, keyRuns } from './whole-keys';

// An issue key in words never breaks at its hyphen (review d2 minor: "… ships. DSP-" / "51 is in 1.1" at 390).
describe('keyRuns', () => {
  it('cuts out each issue key, and nothing else', () => {
    expect(keyRuns('Lena P. hears it is solved when its fix ships. DSP-51 is in 1.1.')).toEqual([
      { text: 'Lena P. hears it is solved when its fix ships. ', key: false },
      { text: 'DSP-51', key: true },
      { text: ' is in 1.1.', key: false },
    ]);
    expect(keyRuns('Waits for DSP-55 and DPF-30, open again')).toEqual([
      { text: 'Waits for ', key: false },
      { text: 'DSP-55', key: true },
      { text: ' and ', key: false },
      { text: 'DPF-30', key: true },
      { text: ', open again', key: false },
    ]);
    expect(keyRuns('FLT-449')).toEqual([{ text: 'FLT-449', key: true }]);
    // A release, a plate, a word with a hyphen: no key.
    expect(keyRuns('Goes out with Depot floor 2.0, van WX 4411, re-sent')).toEqual([
      { text: 'Goes out with Depot floor 2.0, van WX 4411, re-sent', key: false },
    ]);
    expect(keyRuns('')).toEqual([]);
    // A long run of digits a customer typed is no key, so it may still break where the line ends.
    const long = `Order AB-${'7'.repeat(40)} is late`;
    expect(keyRuns(long)).toEqual([{ text: long, key: false }]);
    expect(keyRuns('DSP-1234567')).toEqual([{ text: 'DSP-1234567', key: true }]);
  });
});

@Component({
  imports: [WholeKeys],
  template: `<p><app-whole-keys [text]="text()" /></p>`,
})
class Host {
  readonly text = signal('Lena P. hears it is solved when DSP-55 is done again and ships.');
}

describe('WholeKeys', () => {
  it('draws the words as they are, each key in a run that does not wrap', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('p')?.textContent).toBe(
      'Lena P. hears it is solved when DSP-55 is done again and ships.',
    );
    expect([...el.querySelectorAll('app-whole-keys .key')].map((key) => key.textContent)).toEqual([
      'DSP-55',
    ]);
  });
});
