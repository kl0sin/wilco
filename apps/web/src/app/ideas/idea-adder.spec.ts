import { TestBed } from '@angular/core/testing';
import { IdeaAdder, splitIdea, type NewIdea } from './idea-adder';
import { declared } from '../ui/atoms/testing';

describe('splitIdea', () => {
  it('takes the first sentence as the title, without its full stop, and the rest as why', () => {
    expect(
      splitIdea(
        '  Weekly delivery summary for each customer. Customers ask for it every Monday.  ',
      ),
    ).toEqual({
      title: 'Weekly delivery summary for each customer',
      description: 'Customers ask for it every Monday.',
    });
  });

  it('keeps a question mark or an exclamation mark, which end a sentence too', () => {
    expect(splitIdea('Can drivers swap shifts? Planners spend an hour a day on it.')).toEqual({
      title: 'Can drivers swap shifts?',
      description: 'Planners spend an hour a day on it.',
    });
    expect(splitIdea('No more paper! The depots asked.').title).toBe('No more paper!');
  });

  it('ends the title at a line break, and needs a space after the stop: 2.5 or a.m. stay in it', () => {
    expect(splitIdea('Dark screens at night\nLoaders are dazzled after eight.')).toEqual({
      title: 'Dark screens at night',
      description: 'Loaders are dazzled after eight.',
    });
    expect(splitIdea('Vans out by 6.30 a.m.')).toEqual({
      title: 'Vans out by 6.30 a.m',
      description: '',
    });
  });

  it('with no stop at all, the whole text is the title and there is no why', () => {
    expect(splitIdea('Fuel cards matched against routes')).toEqual({
      title: 'Fuel cards matched against routes',
      description: '',
    });
  });

  it('cuts a title longer than 255 characters at its last space, the rest going to why', () => {
    const words = Array.from({ length: 60 }, (_, at) => `word${at}`).join(' '); // 409 characters
    const { title, description } = splitIdea(words);
    expect(title.length).toBeLessThanOrEqual(255);
    expect(`${title} ${description}`).toBe(words);
    expect(title.endsWith(' ')).toBe(false);
    const solid = 'x'.repeat(300);
    expect(splitIdea(solid)).toEqual({ title: 'x'.repeat(255), description: 'x'.repeat(45) });
  });

  it('says nothing for only spaces', () => {
    expect(splitIdea('   \n ')).toEqual({ title: '', description: '' });
  });
});

describe('IdeaAdder', () => {
  async function render(submit: (idea: NewIdea) => Promise<string | null>) {
    TestBed.configureTestingModule({});
    const fixture = TestBed.createComponent(IdeaAdder);
    fixture.componentRef.setInput('submit', submit);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    const field = el.querySelector('input') as HTMLInputElement;
    const type = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const enter = async () => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await fixture.whenStable();
    };
    return { fixture, el, field, type, enter };
  }

  afterEach(() => document.querySelectorAll('app-idea-adder').forEach((el) => el.remove()));

  it('is one writing field named “Put in an idea”, with the design’s placeholder and the ↵ “puts it in” hint at its end', async () => {
    const { el, field } = await render(() => Promise.resolve(null));
    const hint = el.querySelector('.hint');
    expect([
      el.querySelector(`label[for="${field.id}"]`)?.textContent?.trim(),
      field.placeholder,
      [hint?.querySelector('app-key-cap')?.textContent, hint?.querySelector('span')?.textContent],
      field.getAttribute('autocomplete'),
    ]).toEqual([
      'Put in an idea',
      'Put in an idea: what, then a sentence on why. Enter puts it in.',
      ['↵', 'puts it in'],
      'off',
    ]);
  });

  it('shows the title and why as two quiet lines only once there is a second sentence', async () => {
    const { el, type } = await render(() => Promise.resolve(null));
    await type('Weekly delivery summary for each customer');
    expect(el.querySelector('.preview')).toBeNull();
    await type('Weekly delivery summary for each customer. Customers ask for it.');
    expect(
      [...el.querySelectorAll('.preview > *')].map((line) =>
        line.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual([
      'Title:',
      'Weekly delivery summary for each customer',
      'Why:',
      'Customers ask for it.',
    ]);
  });

  it('puts it in on Enter: the title and why sent, the field cleared and still focused', async () => {
    const sent: NewIdea[] = [];
    const { field, type, enter } = await render((idea) => {
      sent.push(idea);
      return Promise.resolve(null);
    });
    field.focus();
    await type('Weekly delivery summary for each customer. Customers ask for it.');
    await enter();
    await vi.waitFor(() => expect(field.value).toBe(''));
    expect([sent, document.activeElement === field]).toEqual([
      [
        {
          title: 'Weekly delivery summary for each customer',
          description: 'Customers ask for it.',
        },
      ],
      true,
    ]);
  });

  it('sends nothing for Enter on only spaces, nor while an answer is on its way, nor while composing', async () => {
    let answer: (refusal: string | null) => void = () => undefined;
    const submit = vi.fn(() => new Promise<string | null>((resolve) => (answer = resolve)));
    const { field, type, enter, fixture } = await render(submit);
    await type('   ');
    await enter();
    expect(submit).not.toHaveBeenCalled();
    await type('Returns at the door');
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    );
    expect(submit).not.toHaveBeenCalled();
    await enter();
    await enter();
    expect([submit.mock.calls.length, field.readOnly, field.disabled]).toEqual([1, true, false]);
    answer(null);
    await fixture.whenStable();
    await vi.waitFor(() => expect(field.readOnly).toBe(false));
  });

  it('keeps the text after a refusal and says why under the field', async () => {
    const { el, field, type, enter } = await render(() =>
      Promise.resolve('Only people on the board put ideas in.'),
    );
    await type('Returns at the door. Drivers ask.');
    await enter();
    await vi.waitFor(() =>
      expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'Only people on the board put ideas in.',
      ),
    );
    expect(field.value).toBe('Returns at the door. Drivers ask.');
    await type('Returns at the door. Drivers ask often.');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('says “Just put in: …, under …” with the title as a link to the idea, which it hands to openIdea', async () => {
    const { el, fixture } = await render(() => Promise.resolve(null));
    const opened: string[] = [];
    fixture.componentInstance.opened.subscribe((key) => opened.push(key));
    fixture.componentRef.setInput('just', {
      key: 'IDEA-22',
      title: 'Weekly delivery summary for each customer',
      group: 'Not placed',
    });
    await fixture.whenStable();
    const line = el.querySelector('.just');
    const link = line?.querySelector('a');
    expect([line?.textContent?.replace(/\s+/g, ' ').trim(), link?.getAttribute('href')]).toEqual([
      'Just put in: Weekly delivery summary for each customer, under Not placed.',
      '/issues/IDEA-22',
    ]);
    link?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(opened).toEqual(['IDEA-22']);
  });

  it('says one thing at a time in one room under the field, the refusal before the preview before “Just put in”, the room as tall as the tallest, so nothing below moves between them', async () => {
    const { el, fixture, type, enter } = await render(() => Promise.resolve('Not now.'));
    fixture.componentRef.setInput('just', {
      key: 'IDEA-22',
      title: 'Weekly summary',
      group: 'Next',
    });
    await fixture.whenStable();
    const said = () =>
      [...el.querySelectorAll('.room > *')].map((node) => node.className.replace(/\s+/g, ' '));
    const one = said();
    await type('Returns at the door. Drivers ask.');
    const two = said();
    await enter();
    await vi.waitFor(() => expect(el.querySelector('[role="alert"]')).not.toBeNull());
    const three = said();
    await type('Returns at the door');
    expect([one, two, three, said(), el.querySelectorAll('.preview, .said').length]).toEqual([
      ['said just'],
      ['preview'],
      ['said refusal'],
      ['said just'],
      1,
    ]);
    expect(declared(el.querySelector('.room')!, 'min-block-size')).toBe('var(--room)');
  });

  it('puts focus in its field when asked (C, New idea)', async () => {
    const { fixture, field } = await render(() => Promise.resolve(null));
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(field);
  });
});
