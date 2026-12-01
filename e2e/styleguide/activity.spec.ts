import { expect, test, type Locator, type Page } from '@playwright/test';
import { catchMotion, caught } from '../motion.js';

// The shared styles of the issue's Activity and a project's settings Changes (comments plan, Task 2.4): layout is checked here, since jsdom has none. The numbers were measured on the styleguide's history card before entries.css changed (1280 and 390, light and dark), so a change row must draw exactly as it did.
const style = (locator: Locator, property: string, pseudo?: string) =>
  locator.evaluate(
    (node, [name, after]) => getComputedStyle(node, after ?? null).getPropertyValue(name as string),
    [property, pseudo] as const,
  );

const resolved = (page: Page, value: string) =>
  page.evaluate((colour) => {
    const probe = document.createElement('span');
    probe.style.color = colour;
    document.body.append(probe);
    const result = getComputedStyle(probe).color;
    probe.remove();
    return result;
  }, value);

/** What a change row measured before the change, by width. */
const BEFORE = {
  1280: {
    padding: '14px 20px',
    columns: /^24px [\d.]+px [\d.]+px$/,
    rule: '20px',
    timePad: '2px',
    timeColumn: 'auto',
    timeEnd: 20,
  },
  390: {
    padding: '14px 16px',
    columns: /^24px [\d.]+px$/,
    rule: '16px',
    timePad: '6px',
    timeColumn: '2',
    timeEnd: 16,
  },
} as const;
/** The time face, size and colour, by scheme. */
const TIME = {
  light: 'rgb(84, 94, 118)',
  dark: 'rgb(161, 170, 193)',
} as const;

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`settings Changes' rows draw as before, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const row = page.getByRole('list', { name: 'Sample changes' }).locator(':scope > li').nth(1);
      await expect(row).toBeVisible();
      const before = BEFORE[width];
      expect(await style(row, 'padding')).toBe(before.padding);
      expect(await style(row, 'grid-template-columns')).toMatch(before.columns);
      expect(await style(row, 'column-gap')).toBe('12px');
      expect(await style(row, 'left', '::before')).toBe(before.rule);
      expect(await style(row, 'right', '::before')).toBe(before.rule);
      expect(await style(row, 'background-color', '::before')).toBe(
        await resolved(page, 'var(--hairline2)'),
      );
      const time = row.locator('time');
      expect(await style(time, 'font-family')).toContain('Martian Mono');
      expect(await style(time, 'font-size')).toBe('11px');
      expect(await style(time, 'line-height')).toBe('16px');
      expect(await style(time, 'font-variant-numeric')).toBe('tabular-nums');
      expect(await style(time, 'color')).toBe(TIME[colorScheme]);
      expect(await style(time, 'padding-top')).toBe(before.timePad);
      expect(await style(time, 'grid-column-start')).toBe(before.timeColumn);
      const [rowBox, timeBox] = [await row.boundingBox(), await time.boundingBox()];
      expect(
        Math.round(
          (rowBox?.x ?? 0) + (rowBox?.width ?? 0) - (timeBox?.x ?? 0) - (timeBox?.width ?? 0),
        ),
      ).toBe(before.timeEnd);
    });

test('forced colours: the chosen segmented tab is told apart from the others', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide');
  const tabs = page.getByRole('tablist', { name: 'Assistant' }).getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const chosen = tabs.and(page.locator('[aria-selected="true"]'));
  const other = tabs.and(page.locator('[aria-selected="false"]')).first();
  expect(await style(chosen, 'background-color')).toBe(await resolved(page, 'Highlight'));
  expect(await style(chosen, 'background-color')).not.toBe(await style(other, 'background-color'));
  // The label reads in the pair: without opting out, the browser draws a Canvas backplate behind HighlightText and the label vanishes.
  expect(await style(chosen, 'color')).toBe(await resolved(page, 'HighlightText'));
  expect(await style(chosen, 'forced-color-adjust')).toBe('none');
});

// The issue's Activity samples (comments plan Task 2.8): the first stream in the issue parts, Everything, with comment rows, deleted lines and change rows.
const stream = (page: Page) => page.locator('app-issue-parts app-activity-section').first();

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`a comment row's time and body sit as a change row's, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const rows = stream(page).locator('ol.wl-entries > li');
      const comment = rows.and(page.locator('[id^="comment-"]:not(.deleted)')).nth(1);
      const change = rows.and(page.locator(':not([id])')).first();
      await comment.scrollIntoViewIfNeeded();
      const commentTime = comment.locator('a.when time');
      const changeTime = change.locator(':scope > time');
      for (const property of ['font-family', 'font-size', 'line-height', 'color'])
        expect(await style(commentTime, property)).toBe(await style(changeTime, property));
      const end = async (row: Locator, time: Locator) => {
        const [r, t] = [await row.boundingBox(), await time.boundingBox()];
        return Math.round((r?.x ?? 0) + (r?.width ?? 0) - (t?.x ?? 0) - (t?.width ?? 0));
      };
      const start = async (row: Locator, time: Locator) =>
        Math.round(((await time.boundingBox())?.x ?? 0) - ((await row.boundingBox())?.x ?? 0));
      if (width === 1280) {
        // Every time ends at the card's inset, so all times line up.
        expect(await end(comment, commentTime)).toBe(await end(change, changeTime));
        // The time's text stands at the same height in the first line.
        const top = async (row: Locator, time: Locator) =>
          Math.round(
            ((await time.boundingBox())?.y ?? 0) +
              parseFloat(await style(time, 'padding-top')) -
              ((await row.boundingBox())?.y ?? 0),
          );
        expect(await top(comment, commentTime)).toBe(await top(change, changeTime));
      } else {
        // Under 640 the time goes under the first line, in the body column, on both kinds of row ("edited" before it on a comment).
        expect(await start(comment, comment.locator(':scope > .meta'))).toBe(
          await start(change, changeTime),
        );
      }
      // The body spans the body and time columns: it ends at the inset, where the time does.
      const body = comment.locator(':scope > app-markdown');
      expect(await style(body, 'grid-column-end')).toBe('-1');
      const [r, b] = [await comment.boundingBox(), await body.boundingBox()];
      expect(Math.round((r?.x ?? 0) + (r?.width ?? 0) - (b?.x ?? 0) - (b?.width ?? 0))).toBe(
        width === 1280 ? 20 : 16,
      );
      // No row is wider than its card.
      expect(
        await stream(page)
          .locator('.box')
          .evaluate((box) => box.scrollWidth <= box.clientWidth),
      ).toBe(true);
    });

test('the pressed filter looks exactly like a chosen segmented tab', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide');
  const pressed = stream(page).getByRole('button', { name: 'Everything', pressed: true });
  const tab = page.getByRole('tablist', { name: 'Assistant' }).locator('[aria-selected="true"]');
  for (const property of ['background-color', 'color', 'font-weight', 'box-shadow', 'height'])
    expect(await style(pressed, property)).toBe(await style(tab, property));
});

test('the landed ring runs once and goes, and stands still under reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide');
  const row = stream(page).locator('ol.wl-entries > li[id^="comment-"]').first();
  // Focused as the issue page focuses a landed row: the base styles hide the outline of such a row, so the ring is the only mark.
  await row.evaluate((node) => {
    node.tabIndex = -1;
    node.focus();
    node.classList.add('wl-landed');
  });
  expect(await style(row, 'animation-name')).toBe('wl-entry-landed');
  expect(await style(row, 'animation-iteration-count')).toBe('1');
  expect(await style(row, 'animation-duration')).toBe('0.7s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await style(row, 'animation-name')).toBe('none');
  const accent = await resolved(page, 'var(--accent)');
  expect(await style(row, 'box-shadow')).toBe(`${accent} 0px 0px 0px 2px inset`);
  await row.evaluate((node) => node.classList.remove('wl-landed'));
  expect(await style(row, 'box-shadow')).toBe('none');
});

test('forced colours: the pressed filter is told apart, and a landed row shows an outline', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/styleguide');
  const filter = stream(page).getByRole('group', { name: 'Show' });
  const pressed = filter.getByRole('button', { pressed: true });
  const other = filter.getByRole('button', { pressed: false }).first();
  expect(await style(pressed, 'background-color')).toBe(await resolved(page, 'Highlight'));
  expect(await style(pressed, 'background-color')).not.toBe(await style(other, 'background-color'));
  const row = stream(page).locator('ol.wl-entries > li[id^="comment-"]').first();
  await row.evaluate((node) => node.classList.add('wl-landed'));
  expect(await style(row, 'outline-style')).toBe('solid');
  expect(await style(row, 'outline-color')).toBe(await resolved(page, 'Highlight'));
  // Under reduced motion too, where the still ring is a box shadow the theme drops.
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  expect(await style(row, 'outline-style')).toBe('solid');
  expect(await style(row, 'outline-color')).toBe(await resolved(page, 'Highlight'));
});

// Writing in the Activity (comments plan Task 3.9): the composer is the card's first row, so its face column and its text start where a comment row's do, collapsed and opened (the inset is the card's).
const writing = (page: Page) => page.locator('app-issue-parts app-activity-section.writing');
/** Where the first line of text inside an element starts, from its first text node. */
const textStart = (locator: Locator) =>
  locator.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode: (text) =>
        text.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    const first = walker.nextNode();
    if (!first) return Number.NaN;
    const range = document.createRange();
    range.selectNodeContents(first);
    return Math.round(range.getBoundingClientRect().left);
  });
const left = async (locator: Locator) => Math.round((await locator.boundingBox())?.x ?? Number.NaN);
const wide = async (locator: Locator) =>
  Math.round((await locator.boundingBox())?.width ?? Number.NaN);

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the composer row shares a comment row's face column and text start, collapsed and opened, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const section = writing(page);
      const composer = section.locator('app-comment-composer');
      const row = section.locator('ol.wl-entries > li[id^="comment-"]:not(.deleted)').first();
      await composer.scrollIntoViewIfNeeded();
      const rowFace = row.locator(':scope > .face');
      const rowText = await textStart(row.locator(':scope > .body'));
      expect(await left(composer.locator('.face'))).toBe(await left(rowFace));
      expect(await wide(composer.locator('.face'))).toBe(await wide(rowFace));
      expect(await textStart(composer.getByRole('button', { name: 'Write a comment' }))).toBe(
        rowText,
      );
      // Variant A, a quiet field: a 36 px fill in --composer-fill with no ring, 8 px into the gutter so its words sit on the column above, its right edge the time's; the face centred on it.
      const write = composer.getByRole('button', { name: 'Write a comment' });
      const fill = composer.locator('.fill');
      expect(await style(fill, 'background-color')).toBe(
        await resolved(page, 'var(--composer-fill)'),
      );
      expect(await style(write, 'box-shadow')).toBe('none');
      expect(await style(fill, 'box-shadow')).toBe('none');
      const box = (await fill.boundingBox())!;
      const time = (await row.locator(':scope > .meta, :scope > time').first().boundingBox())!;
      expect(Math.round(box.height)).toBe(36);
      expect(Math.round(box.x)).toBe((await textStart(row.locator(':scope > .body'))) - 8);
      if (width === 1280)
        expect(Math.round(box.x + box.width)).toBe(Math.round(time.x + time.width));
      const face = (await composer.locator('.face').boundingBox())!;
      expect(Math.round(face.y + face.height / 2)).toBe(Math.round(box.y + box.height / 2));
      // Only the field answers the pointer.
      await composer.locator('.face').hover();
      expect(await style(fill, 'background-color')).toBe(
        await resolved(page, 'var(--composer-fill)'),
      );
      await write.hover();
      await expect
        .poll(() => style(fill, 'background-color'))
        .toBe(await resolved(page, 'var(--composer-fill-hover)'));
      await write.click();
      const form = composer.locator('app-comment-form');
      await expect(form).toBeVisible();
      expect(await left(composer.locator('.face'))).toBe(await left(rowFace));
      expect(await left(form)).toBe(await left(row.locator(':scope > .body')));
      // The editor has no frame: the description's look, the caret alone.
      const field = form.locator('app-description-field .frame');
      expect(await style(field, 'box-shadow')).toBe('none');
      expect(await style(field, 'border-top-width')).toBe('0px');
      expect(
        await section.locator('.box').evaluate((box) => box.scrollWidth <= box.clientWidth),
      ).toBe(true);
    });

// Opening keeps one surface (comments design, composer variant A): every frame until the card is still, never the button and the text together, and the text in the editor's body font from the first frame it shows. The rows below are led down: their lead is caught as it starts and read on its own clock, at its start, its middle and its end, so a busy machine that draws fewer frames reads the same. Under reduced motion nothing on the card moves and all of it lands in the frame that opens, nothing drawn half-way.
const WRITING = 'app-issue-parts app-activity-section.writing';
type Frame = { button: boolean; text: string | null; row: number; fill: number };
const SAMPLE = (section: string) =>
  new Promise<void>((first) => {
    const state = window as unknown as { composerFrames: Frame[]; sampling: boolean };
    state.composerFrames = [];
    state.sampling = true;
    const host = document.querySelector(section)!;
    const card = host.querySelector('.box')!;
    const row = card.querySelector('ol.wl-entries > li')!;
    const tick = () => {
      const text = host.querySelector<HTMLElement>(
        'app-comment-composer textarea, app-comment-composer .ProseMirror',
      );
      state.composerFrames.push({
        button: !!host.querySelector('app-comment-composer button.write'),
        text: text && `${getComputedStyle(text).fontFamily} ${getComputedStyle(text).fontSize}`,
        row: row.getBoundingClientRect().top - card.getBoundingClientRect().top,
        fill: Number(getComputedStyle(host.querySelector('app-comment-composer .fill')!).opacity),
      });
      first();
      if (state.sampling) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
/** The card's motions still running, loops left out. */
const running = (section: Locator) => () =>
  section.evaluate(
    (node) =>
      node
        .getAnimations({ subtree: true })
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().iterations !== Infinity,
        ).length,
  );

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`the composer opens as one surface, the rows led, ${reducedMotion} motion`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.goto('/styleguide');
    const section = writing(page);
    const write = section.getByRole('button', { name: 'Write a comment' });
    await write.scrollIntoViewIfNeeded();
    await write.hover();
    await expect(section.locator('ol.wl-entries > li').first()).toBeVisible();
    // The editor's chunk is in (the styleguide's description editors draw with it), so the form opens with the editor; sizes are read once the card is still.
    await expect(page.locator('app-description-field .ProseMirror').first()).toBeAttached();
    await expect.poll(running(section)).toBe(0);
    const offset = () =>
      section.evaluate(
        (node) =>
          node.querySelector('ol.wl-entries > li')!.getBoundingClientRect().top -
          node.querySelector('.box')!.getBoundingClientRect().top,
      );
    const before = await offset();
    await page.evaluate(catchMotion, {
      target: `${WRITING} .rows`,
      name: 'transform',
      probe: `${WRITING} ol.wl-entries > li`,
      from: `${WRITING} .box`,
      within: WRITING,
    });
    await page.evaluate(SAMPLE, WRITING);
    await write.click();
    await expect(section.locator('app-comment-composer button.write')).toHaveCount(0);
    await expect(section.locator('app-comment-composer .ProseMirror')).toBeAttached();
    await expect.poll(running(section)).toBe(0);
    const after = await offset();
    const frames = await page.evaluate(() => {
      const state = window as unknown as { composerFrames: Frame[]; sampling: boolean };
      state.sampling = false;
      return state.composerFrames;
    });
    const open = frames.findIndex((frame) => !frame.button);
    expect(open).toBeGreaterThan(0);
    expect(frames.filter((frame) => frame.button && frame.text)).toEqual([]);
    expect(new Set(frames.map((frame) => frame.text).filter(Boolean)).size).toBe(1);
    expect(frames[open]?.text).toMatch(/Instrument Sans/);
    expect(after - before).toBeGreaterThan(100);
    if (reducedMotion === 'reduce') {
      // Nothing on the card moves, and the rows stand where they stood until the frame that opens, in their new place in it, with the fill gone.
      const motions = await page.evaluate(
        () => (window as unknown as { motions: { name: string; duration: number }[] }).motions,
      );
      expect(motions.filter((motion) => motion.duration > 1)).toEqual([]);
      expect(frames.slice(0, open).map((frame) => Math.round(frame.row - before))).toEqual(
        frames.slice(0, open).map(() => 0),
      );
      expect(frames[open]!.row).toBeCloseTo(after, 0);
      expect(frames[open]?.fill).toBe(0);
      // And they stay there: no frame after the open one shows the rows anywhere else.
      expect(frames.slice(open).map((frame) => Math.round(frame.row - after))).toEqual(
        frames.slice(open).map(() => 0),
      );
    } else {
      // Led: they start where they stood, are part of the way down at the middle of the lead, and land where they now stand.
      await expect.poll(() => caught(page)).not.toBeNull();
      const [start, middle, end] = (await caught(page))!.at.map((point) => point.top) as [
        number,
        number,
        number,
      ];
      expect(start).toBeCloseTo(before, 0);
      expect(end).toBeCloseTo(after, 0);
      expect(middle).toBeGreaterThan(start + (end - start) * 0.2);
      expect(middle).toBeLessThan(start + (end - start) * 0.8);
    }
  });

// "Draft kept" (issue preview plan, delivery 1a): plain text with the restored line's clock, on Edit's baseline in the description card's head, at the end of the closed "Write a comment" field and in an edited comment's third cell after its ⋯; no outline, no background, 4.5:1 against what it stands on.
/** WCAG's contrast ratio of two computed `rgb()` colours. */
function contrast(a: string, b: string): number {
  const luminance = (rgb: string) => {
    const [r = 0, g = 0, bl = 0] = (rgb.match(/[\d.]+/g) ?? []).map(Number).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** The bottom of the first text a locator holds (where its words sit, for two runs of one size). */
const textBottom = (locator: Locator) =>
  locator.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode: (text) =>
        text.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    const first = walker.nextNode();
    if (!first) return Number.NaN;
    const range = document.createRange();
    range.selectNodeContents(first);
    return range.getBoundingClientRect().bottom;
  });
const background = (locator: Locator) =>
  locator.evaluate((node) => getComputedStyle(node).backgroundColor);

for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`"Draft kept" is quiet text on Edit's baseline, with no outline or background and 4.5:1, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const card = page.locator('app-issue-parts app-description-card.kept-description');
      const drafts = page.locator('app-issue-parts app-activity-section.kept-drafts');
      await card.scrollIntoViewIfNeeded();
      const description = card.locator('.head .kept');
      const edit = card.getByRole('button', { name: 'Edit description' });
      await expect(description).toHaveText('Draft kept');
      expect(Math.abs((await textBottom(description)) - (await textBottom(edit)))).toBeLessThan(1);
      const composer = drafts.locator('app-comment-composer .kept');
      const comment = drafts.locator('ol.wl-entries > li .kept');
      await expect(composer).toHaveText('Draft kept');
      await expect(comment).toHaveText('Draft kept');
      const surfaces: [Locator, Locator][] = [
        [description, card.locator('section.wl-card')],
        [composer, drafts.locator('app-comment-composer .fill')],
        [comment, drafts.locator('.wl-card')],
      ];
      for (const [line, surface] of surfaces) {
        expect(await style(line, 'outline-style')).toBe('none');
        // The reset gives every element a solid border of no width, so "no border" is a width of nothing on every side.
        expect(await style(line, 'border-width')).toBe('0px');
        expect(await style(line, 'box-shadow')).toBe('none');
        expect(await background(line)).toBe('rgba(0, 0, 0, 0)');
        expect(await style(line, 'color')).toBe(await resolved(page, 'var(--text2)'));
        await expect(line.locator('app-icon')).toHaveAttribute('name', 'clock');
        expect(
          contrast(await style(line, 'color'), await background(surface)),
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
    });

// Nothing moves when "Draft kept" appears (review 1 of delivery 1): an idea's long heading stays on one line and Edit where it stood, the clock in E's cap's box and its words for screen readers only under 640; an edited comment's line stands in its third cell, so the row is as tall as one without it.
for (const width of [1280, 390] as const)
  test(`"Draft kept" takes no height, on an idea's heading and on a comment, at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/styleguide');
    const why = page.locator('app-issue-parts app-description-card.kept-why');
    await why.scrollIntoViewIfNeeded();
    const height = (locator: Locator) =>
      locator.evaluate((node) => node.getBoundingClientRect().height);
    expect(await height(why.locator('.head h2'))).toBe(20);
    // Edit stands where it stands on a card with no kept draft; under 640 the clock takes E's cap's box.
    const edge = (locator: Locator) =>
      locator.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const card = node.closest('section')!.getBoundingClientRect();
        return [box.left - card.left, box.right - card.right, box.top - card.top];
      });
    const plain = page.locator('app-issue-parts app-description-card.kept-description');
    expect(await edge(why.getByRole('button', { name: 'Edit description' }))).toEqual(
      await edge(plain.getByRole('button', { name: 'Edit description' })),
    );
    expect(await height(why.locator('.head'))).toBe(
      await height(page.locator('app-issue-parts app-description-card.kept-description .head')),
    );
    await expect(why.locator('.head .kept')).toHaveText('Draft kept');
    const rows = page.locator(
      'app-issue-parts app-activity-section.kept-drafts ol.wl-entries > li',
    );
    const kept = rows.filter({ has: page.locator('.kept') }).first();
    const meta = kept.locator('.meta');
    expect(await meta.locator('.kept').evaluate((node) => node.parentElement?.className)).toBe(
      'meta',
    );
    expect(await height(meta)).toBe(width < 640 ? 22 : 20);
  });

// Mentions (For you plan, Task 4a.4): "@" and the name in the text's weight 600, never a link, no pill (no background, border, ring or shadow) and no colour of their own; a person who has left in --text2; 4.5:1 or more against the card, in both themes; no id in the page.
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`a mention is bold text, no pill and no colour, a person who has left quiet, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const sample = page.locator('app-issue-parts app-mention-sample');
      await sample.scrollIntoViewIfNeeded();
      const mentions = sample.locator('.wl-mention');
      await expect(mentions).toHaveText(['@Anna K.', '@Piotr', '@Ewa N.']);
      const surface = sample.locator('section.wl-card');
      const text = await style(sample.locator('.prose'), 'color');
      for (const [index, colour] of [
        [0, text],
        [1, text],
        [2, await resolved(page, 'var(--text2)')],
      ] as const) {
        const mention = mentions.nth(index);
        expect(await mention.evaluate((node) => node.tagName)).toBe('SPAN');
        expect(await style(mention, 'font-weight')).toBe('600');
        expect(await background(mention)).toBe('rgba(0, 0, 0, 0)');
        expect(await style(mention, 'border-width')).toBe('0px');
        expect(await style(mention, 'outline-style')).toBe('none');
        expect(await style(mention, 'box-shadow')).toBe('none');
        expect(await style(mention, 'text-decoration-line')).toBe('none');
        expect(await style(mention, 'color')).toBe(colour);
        expect(contrast(colour, await background(surface))).toBeGreaterThanOrEqual(4.5);
      }
      expect(await sample.locator('a').count()).toBe(0);
      expect(await sample.innerHTML()).not.toMatch(/mention:user|019aa0c0/);
    });

// The @ picker (For you plan, Task 4b.3): the app's menu panel, inside the window with 8 px to spare at 390; its rows and the chosen one's fill carry no ring, border or outline inside the panel's edge, and no orange; the names and the quiet lines 4.5:1 or more against the panel, in both themes.
for (const width of [1280, 390] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the @ picker is the menu panel with plain rows, no ring inside it, and readable quiet lines, ${colorScheme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/styleguide');
      const pickers = page.locator('app-issue-parts app-mention-picker');
      await expect(pickers).toHaveCount(4);
      await pickers.first().scrollIntoViewIfNeeded();
      const first = pickers.first();
      await expect(first.locator('.head')).toHaveText('People who can read Dispatch');
      await expect(first.getByRole('option')).toHaveText([
        'Tom R.',
        'Anna K.',
        'Jan S. – test account for the maintenance crew',
        'Piotr',
      ]);
      await expect(first.getByRole('option', { selected: true })).toHaveText('Anna K.');
      await expect(pickers.nth(1).locator('.quiet')).toHaveText([
        'Nobody by that name can read Dispatch.',
        'Olek B. cannot open Dispatch and is not offered.',
      ]);
      await expect(pickers.nth(2).locator('.quiet')).toHaveText([
        'Nobody by that name can read Dispatch.',
      ]);
      const accent = await resolved(page, 'var(--accent)');
      const hover = await resolved(page, 'var(--hover)');
      for (const picker of await pickers.all()) {
        const box = (await picker.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(8);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 8);
        expect(await picker.evaluate((node) => node.classList.contains('wl-menu-panel'))).toBe(
          true,
        );
        const panel = await background(picker);
        for (const part of await picker.locator('.list, [role="option"], .quiet, .head').all()) {
          expect(await style(part, 'box-shadow')).toBe('none');
          expect(await style(part, 'border-top-width')).toBe('0px');
          expect(await style(part, 'outline-style')).toBe('none');
          expect(await style(part, 'color')).not.toBe(accent);
          expect(await background(part)).not.toBe(accent);
          expect(contrast(await style(part, 'color'), panel)).toBeGreaterThanOrEqual(4.5);
        }
      }
      // Nine readers: eight rows show and the list scrolls.
      const nine = pickers.nth(3).locator('.list');
      await expect(nine.getByRole('option')).toHaveCount(9);
      const [shown, whole, row] = await nine.evaluate((node) => [
        node.clientHeight,
        node.scrollHeight,
        node.querySelector('[role="option"]')!.getBoundingClientRect().height,
      ]);
      expect(shown).toBe(8 * row);
      expect(whole).toBeGreaterThan(shown);
      const chosen = first.getByRole('option', { selected: true });
      expect(await background(chosen)).toBe(hover);
      expect(await background(first.getByRole('option').first())).toBe('rgba(0, 0, 0, 0)');
    });
