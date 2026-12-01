import type { ViewPage } from '@wilco/contracts';

/** A sentence that starts with a place's name ("the board" on the organisation's Ideas) starts with a capital. */
const cap = (words: string) => words.charAt(0).toLocaleUpperCase() + words.slice(1);

/** Every sentence of saved views (views design, "Every sentence a person reads"): no count anywhere. */
export const VIEW_WORDS = {
  views: $localize`Views`,
  moreViews: $localize`More views`,
  fewerViews: $localize`Fewer views`,
  optionsOf: (name: string) => $localize`Options of the view ${name}:name:`,
  whose: (project: string) => $localize`${project}:project:’s view, for everyone who reads it.`,
  orgWhose: $localize`The organisation’s Ideas’ view, for everyone who reads it.`,
  /** The organisation's Ideas, where a sentence names the place. */
  theBoard: $localize`the board`,
  // A name that ends in a full stop (Maja W.) ends the sentence itself.
  madeBy: (person: string) =>
    person.endsWith('.')
      ? $localize`Made by ${person}:person:`
      : $localize`Made by ${person}:person:.`,
  changedBy: (person: string, date: string) =>
    $localize`Changed by ${person}:person:, ${date}:date:.`,
  rename: $localize`Rename`,
  moveUp: $localize`Move up`,
  moveDown: $localize`Move down`,
  copyItsAddress: $localize`Copy its address`,
  removeForEveryone: $localize`Remove for everyone`,
  saveAsView: $localize`Save as a view`,
  copyTheAddress: $localize`Copy the address`,
  nameLabel: $localize`A name for this view`,
  renameLabel: $localize`A new name for the view`,
  namePlaceholder: $localize`Name this view`,
  renamePlaceholder: $localize`A new name`,
  savesFor: (project: string) => $localize`saves it for everyone on ${project}:project:`,
  renamesFor: $localize`renames it for everyone`,
  cancel: $localize`Cancel`,
  needsName: $localize`A view needs a name.`,
  nameTaken: (project: string) =>
    cap($localize`${project}:project: has a view by that name already.`),
  full: (project: string) =>
    cap($localize`${project}:project: has as many views as it can keep. Remove one first.`),
  saveForEveryone: $localize`Save for everyone`,
  saveAsNew: $localize`Save as a new view`,
  reset: $localize`Reset`,
  dropGone: $localize`Drop what no longer exists`,
  removed: $localize`This view was removed.`,
  saved: (name: string, project: string) =>
    $localize`Saved ${name}:name: for everyone on ${project}:project:.`,
  savedForEveryone: (name: string) => $localize`Saved ${name}:name: for everyone.`,
  dropped: (name: string) => $localize`Dropped what no longer exists from ${name}:name:.`,
  renamed: (name: string) => $localize`Renamed to ${name}:name: for everyone.`,
  removedFor: (name: string) => $localize`Removed ${name}:name: for everyone.`,
  undoRemoved: (name: string) => $localize`Removed ${name}:name:.`,
  undoBack: (name: string) => $localize`${name}:name: is back as it was.`,
  undoRenamed: (name: string) => $localize`Renamed back to ${name}:name:.`,
  undoRestored: (name: string) => $localize`${name}:name: is back.`,
  undoChanged: (name: string) => $localize`${name}:name: was not put back: it changed meanwhile.`,
  undoTaken: (name: string, project: string) =>
    $localize`${name}:name: was not put back: ${project}:project: has a view by that name already.`,
  movedUp: (name: string) => $localize`Moved ${name}:name: up.`,
  movedDown: (name: string) => $localize`Moved ${name}:name: down.`,
  first: (name: string) => $localize`${name}:name: is already first.`,
  last: (name: string) => $localize`${name}:name: is already last.`,
  copied: $localize`Address copied.`,
  notCopied: $localize`The address could not be copied.`,
  failed: $localize`The view could not be saved. Try again.`,
  notRemoved: $localize`The view could not be removed. Try again.`,
  changedMeanwhile: (name: string) => $localize`${name}:name: changed meanwhile.`,
  emptyLane: (lane: string) => $localize`Nothing in ${lane}:lane: in this view.`,
  outside: $localize`Some changes are outside this view:`,
  wholeBoard: $localize`the whole board`,
  sub: (page: ViewPage, project: string): string =>
    ({
      issues: $localize`Issues view in ${project}:project:`,
      backlog: $localize`Backlog view in ${project}:project:`,
      board: $localize`Board view in ${project}:project:`,
      ideas: project ? $localize`Ideas view in ${project}:project:` : $localize`Ideas view`,
    })[page],
  page: (page: ViewPage): string =>
    ({
      issues: $localize`Issues`,
      backlog: $localize`Backlog`,
      board: $localize`Board`,
      ideas: $localize`Ideas`,
    })[page],
} as const;
