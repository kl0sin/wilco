import { signal } from '@angular/core';
import { PLAIN_DESCRIPTION } from './app/issues/testing';
import { LiveUpdates } from './app/live/live-updates';
import { FakeLive } from './app/live/testing';
import { PROSE_STYLES } from './app/ui/atoms/prose-styles';

/** Every spec's TestBed (angular.json, test `providersFile`): the description editor's chunk never arrives, so a page or a dialog shows the plain text area whatever ran before it. The editor's own specs and the dialog's give the real one. prose.css counts as in: jsdom loads no stylesheet, so the parts that wait for it would stay unseen. No live stream: a spec tells the pages what one would (`fakeLive()`); the live service's own spec gives the real one. */
const IN = signal(true);

export default [
  PLAIN_DESCRIPTION,
  { provide: PROSE_STYLES, useValue: () => IN },
  { provide: LiveUpdates, useClass: FakeLive },
];
