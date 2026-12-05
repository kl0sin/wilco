import { signal } from '@angular/core';
import { PLAIN_DESCRIPTION } from './app/issues/testing';
import { PROSE_STYLES } from './app/ui/atoms/prose-styles';

/** Every spec's TestBed (angular.json, test `providersFile`): the description editor's chunk never arrives, so a page or a dialog shows the plain text area whatever ran before it. The editor's own specs and the dialog's give the real one. prose.css counts as in: jsdom loads no stylesheet, so the parts that wait for it would stay unseen. */
const IN = signal(true);

export default [PLAIN_DESCRIPTION, { provide: PROSE_STYLES, useValue: () => IN }];
