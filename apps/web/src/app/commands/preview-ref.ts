import { signal } from '@angular/core';
import type { DialogRef } from '@angular/cdk/dialog';

/** The board's modal while it is open (issue preview design, call 36): set by the preview, read by `opensOnKey`, so the parts inside the modal keep their keys while any other dialog, menu or overlay still refuses them. A service area's root signal, reached only from lazy code. */
export const previewDialog = signal<DialogRef<unknown, unknown> | null>(null);

/** Whether `element` lies inside the preview's own modal. */
export function inPreviewDialog(element: Element | null | undefined): boolean {
  const pane = previewDialog()?.overlayRef.overlayElement;
  return !!pane && !!element && pane.contains(element);
}

/** The modal's box rule (design, "The modal on the board"): 1160 at most, 24 inside each side of the sheet, centred in it; its top 12 under the lane heads (never above 16) whenever that leaves the box at least 400 tall, else no lower than 30 % of the window; its bottom 16 above the window's edge. */
export const MODAL_BOX = {
  most: 1160,
  side: 24,
  under: 12,
  edge: 16,
  highest: 0.3,
  least: 400,
} as const;

export interface ModalBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The modal's box for the sheet (`main`'s box) and the lane heads' bottom (null without lane heads) in a window `height` tall. */
export function modalBox(
  sheet: { left: number; width: number },
  heads: number | null,
  height: number,
): ModalBox {
  const width = Math.min(MODAL_BOX.most, sheet.width - 2 * MODAL_BOX.side);
  const under = Math.max(MODAL_BOX.edge, heads === null ? 0 : heads + MODAL_BOX.under);
  const top = Math.round(
    height - under - MODAL_BOX.edge >= MODAL_BOX.least
      ? under
      : Math.max(MODAL_BOX.edge, Math.min(under, height * MODAL_BOX.highest)),
  );
  return {
    left: Math.round(sheet.left + (sheet.width - width) / 2),
    top,
    width: Math.round(width),
    height: Math.round(height - top - MODAL_BOX.edge),
  };
}
