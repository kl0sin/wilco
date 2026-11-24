import { TestBed } from '@angular/core/testing';
import { ProjectTile, keyType, tileLook } from './project-tile';

/** A small seeded generator (mulberry32), so the 200 keys are the same on every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const KEY_CHARS = `${LETTERS}0123456789`;
/** Project keys as the API allows them: 2 to 10 capitals and digits, starting with a letter. */
function keys(count: number): string[] {
  const random = seeded(2026);
  const pick = (from: string) => from[Math.floor(random() * from.length)] ?? 'A';
  return Array.from({ length: count }, (_, i) => {
    const length = 2 + (i % 9);
    return pick(LETTERS) + Array.from({ length: length - 1 }, () => pick(KEY_CHARS)).join('');
  });
}

async function render(key: string) {
  const fixture = TestBed.createComponent(ProjectTile);
  fixture.componentRef.setInput('project', { id: '019aa0c0-0000-7000-8000-000000000100', key });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('tileLook', () => {
  it('gives the same key the same tile, every time', () => {
    for (const key of ['FLT', 'DSK', 'PLT', 'OPS', 'FLEETOPS10']) {
      expect(tileLook(key)).toEqual(tileLook(key));
    }
  });

  it('spreads 200 keys of 2 to 10 characters over every motif, every tone and every pairing', () => {
    const looks = keys(200).map(tileLook);
    const motifs = new Set(looks.map((look) => look.motif));
    const tones = new Set(looks.map((look) => look.tone));
    const pairs = new Set(looks.map((look) => `${look.motif}/${look.tone}`));
    expect([[...motifs].sort(), [...tones].sort(), pairs.size]).toEqual([
      [1, 2, 3, 4],
      [1, 2, 3, 4],
      16,
    ]);
    // No motif or tone takes more than twice its fair share.
    for (const value of [1, 2, 3, 4]) {
      expect(looks.filter((look) => look.motif === value).length).toBeLessThan(100);
      expect(looks.filter((look) => look.tone === value).length).toBeLessThan(100);
    }
  });

  it('depends on the key only, so keys of every length get a look', () => {
    for (const key of keys(18)) {
      const look = tileLook(key);
      expect([look.motif >= 1 && look.motif <= 4, look.tone >= 1 && look.tone <= 4]).toEqual([
        true,
        true,
      ]);
    }
  });
});

describe('keyType', () => {
  it.each([
    ['FL', 24, null],
    ['FLT', 24, null],
    ['FLEE', 19, null],
    ['FLEET', 13, 40],
    ['FLEETOPS10', 13, 40],
  ] as const)('sets %s at %i px, squeezed to %s', (key, size, length) => {
    expect(keyType(key)).toEqual({ size, length });
  });
});

describe('ProjectTile', () => {
  it('draws the key on the motif and tone the key picks, hidden from screen readers, without a colour of its own', async () => {
    const host = await render('FLT');
    const svg = host.querySelector('svg');
    const look = tileLook('FLT');
    expect([
      host.getAttribute('aria-hidden'),
      svg?.getAttribute('data-motif'),
      svg?.getAttribute('data-tone'),
      host.querySelector('text')?.textContent?.trim(),
      host.querySelector('text')?.getAttribute('font-size'),
      host.querySelector('text')?.getAttribute('textLength'),
      host.querySelectorAll('[style]').length,
    ]).toEqual(['true', String(look.motif), String(look.tone), 'FLT', '24', null, 0]);
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('squeezes a ten-character key into the tile', async () => {
    const text = (await render('FLEETOPS10')).querySelector('text');
    expect([
      text?.textContent?.trim(),
      text?.getAttribute('font-size'),
      text?.getAttribute('textLength'),
      text?.getAttribute('lengthAdjust'),
    ]).toEqual(['FLEETOPS10', '13', '40', 'spacingAndGlyphs']);
  });

  it('draws each of the four motifs', async () => {
    const seen = new Set<string | null | undefined>();
    for (const key of keys(40)) {
      seen.add((await render(key)).querySelector('svg')?.getAttribute('data-motif'));
      TestBed.resetTestingModule();
    }
    expect([...seen].sort()).toEqual(['1', '2', '3', '4']);
  });
  it('draws at 28 px in a picker, and leaves out a key of five or more characters it could not set legibly', async () => {
    const fixture = TestBed.createComponent(ProjectTile);
    fixture.componentRef.setInput('size', 28);
    const draw = async (key: string) => {
      fixture.componentRef.setInput('project', { id: '019aa0c0-0000-7000-8000-000000000100', key });
      await fixture.whenStable();
      const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
      return [svg?.getAttribute('width'), svg?.querySelector('text')?.textContent?.trim() ?? null];
    };
    expect(await draw('FLT')).toEqual(['28', 'FLT']);
    expect(await draw('CREW')).toEqual(['28', 'CREW']);
    expect(await draw('LOGISTICS1')).toEqual(['28', null]);
  });
  it('draws at 16 px in a menu row with its motif and tone and no letters, which the row prints beside it', async () => {
    const fixture = TestBed.createComponent(ProjectTile);
    fixture.componentRef.setInput('size', 16);
    const draw = async (key: string) => {
      fixture.componentRef.setInput('project', { id: '019aa0c0-0000-7000-8000-000000000200', key });
      await fixture.whenStable();
      const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
      return [
        svg?.getAttribute('width'),
        svg?.getAttribute('data-motif'),
        svg?.getAttribute('data-tone'),
        svg?.querySelector('text') ?? null,
      ];
    };
    for (const key of ['DSP', 'DPF', 'LOGISTICS1']) {
      const { motif, tone } = tileLook(key);
      expect(await draw(key)).toEqual(['16', String(motif), String(tone), null]);
    }
  });
});

describe('ProjectTile, quiet', () => {
  it('greys itself when quiet (an archived project), and only then', async () => {
    const fixture = TestBed.createComponent(ProjectTile);
    fixture.componentRef.setInput('project', {
      id: '019aa0c0-0000-7000-8000-000000000100',
      key: 'HRB',
    });
    await fixture.whenStable();
    const svg = () => (fixture.nativeElement as HTMLElement).querySelector('svg') as SVGElement;
    const look = () => [getComputedStyle(svg()).filter, getComputedStyle(svg()).opacity];
    const loud = look();
    fixture.componentRef.setInput('quiet', true);
    await fixture.whenStable();
    expect([loud, look()]).toEqual([
      ['none', '1'],
      ['grayscale(1)', '0.6'],
    ]);
  });
});
