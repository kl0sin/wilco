/** How far, in px, each foot's face stands off the middle of its first line of words (a board card's `.last`), for `evaluateAll`. It measures the drawing, not its host, which a flex row may stretch to the height of the words, and the first line alone, not the whole block. */
export function facesOffLine(feet: Element[]): number[] {
  return feet.flatMap((foot) => {
    const face = foot.querySelector(':is(app-face, app-customer-face, app-mark) :is(svg, img)');
    const words = foot.querySelector(':scope > span');
    if (!face || !words) return [];
    const range = document.createRange();
    range.selectNodeContents(words);
    const first = [...range.getClientRects()].find((line) => line.width > 0)!;
    const box = face.getBoundingClientRect();
    return [Math.round(Math.abs(box.top + box.height / 2 - (first.top + first.height / 2)))];
  });
}
