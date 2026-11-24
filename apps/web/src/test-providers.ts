import { PLAIN_DESCRIPTION } from './app/issues/testing';

/** Every spec's TestBed (angular.json, test `providersFile`): the description editor's chunk never arrives, so a page or a dialog shows the plain text area whatever ran before it. The editor's own specs and the dialog's give the real one. */
export default [PLAIN_DESCRIPTION];
