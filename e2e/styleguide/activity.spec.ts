import { expect, test, type Locator, type Page } from '@playwright/test';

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

// Opening keeps one surface (comments design, composer variant A): sampled frame by frame, never the button and the text together, the text in the editor's body font from the first frame, and the rows below led down over several frames; under reduced motion all of it in one frame, nothing drawn half-way.
const OPENING = () =>
  new Promise<{ button: boolean; text: string | null; row: number; fill: number }[]>((done) => {
    const section = document.querySelector('app-issue-parts app-activity-section.writing')!;
    const card = section.querySelector('.box')!;
    const row = card.querySelector('ol.wl-entries > li')!;
    const t0 = performance.now();
    const frames: { button: boolean; text: string | null; row: number; fill: number }[] = [];
    const tick = () => {
      const text = section.querySelector<HTMLElement>(
        'app-comment-composer textarea, app-comment-composer .ProseMirror',
      );
      frames.push({
        button: !!section.querySelector('app-comment-composer button.write'),
        text: text && `${getComputedStyle(text).fontFamily} ${getComputedStyle(text).fontSize}`,
        row: row.getBoundingClientRect().top - card.getBoundingClientRect().top,
        fill: Number(
          getComputedStyle(section.querySelector('app-comment-composer .fill')!).opacity,
        ),
      });
      if (performance.now() - t0 < 600) requestAnimationFrame(tick);
      else done(frames);
    };
    requestAnimationFrame(tick);
  });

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
    // Pointing at the field brings the editor's chunk; read sizes only once the list has drawn.
    await write.hover();
    await expect(section.locator('ol.wl-entries > li').first()).toBeVisible();
    await page.waitForTimeout(1000);
    const sampling = page.evaluate(OPENING);
    await write.click();
    const frames = await sampling;
    const open = frames.findIndex((frame) => !frame.button);
    expect(open).toBeGreaterThan(-1);
    expect(frames.filter((frame) => frame.button && frame.text)).toEqual([]);
    expect(new Set(frames.map((frame) => frame.text).filter(Boolean)).size).toBe(1);
    expect(frames[open]?.text).toMatch(/Instrument Sans/);
    const first = frames[0]!.row;
    const last = frames.at(-1)!.row;
    const steps = frames.slice(1).map((frame, i) => Math.abs(frame.row - frames[i]!.row));
    if (reducedMotion === 'reduce') {
      // One jump, and the fill gone in that same frame.
      expect(steps.filter((step) => step > 0.5)).toHaveLength(1);
      expect(frames[open]?.fill).toBe(0);
    } else {
      expect(last - first).toBeGreaterThan(100);
      expect(steps.filter((step) => step > 0.5).length).toBeGreaterThan(5);
      expect(Math.max(...steps)).toBeLessThan(40);
    }
  });
