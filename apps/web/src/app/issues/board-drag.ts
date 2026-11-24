import type { BoardCard, Status } from '@wilco/contracts';
import { PointerDrag, type DragDrop, type DragHooks } from './pointer-drag';

export { DRAG_MOTION, isDrag, slotAt, travelTilt } from './pointer-drag';

/** A card let go on a column or a done section (`DragDrop` of the shared drag). */
export type BoardDrop = DragDrop<BoardCard, Status>;
/** What the board page tells the drag and hears from it. */
export type BoardDragHooks = DragHooks<BoardCard, Status>;

/** The board's drag: the shared pointer drag (`pointer-drag.ts`) on cards and statuses. */
export class BoardDrag extends PointerDrag<BoardCard, Status> {}
