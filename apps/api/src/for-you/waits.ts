import type { MentionSource } from '@wilco/contracts';

// The mentions that wait for P's answer (owner's question 3, open question 1; built as the controller's rule (c)). The one place: the classification takes this list as a parameter of its SQL, the follow read's `waiting` comes from the same fragment, and the web reads only `waits` and `waiting`. Rule (a) is ['comment_with_move']; rule (b) adds 'comment_with_assignment'.
export const WAITING_SOURCES: readonly MentionSource[] = ['comment', 'comment_with_move'];
export const waitsFor = (source: MentionSource): 'answer' | 'open' =>
  WAITING_SOURCES.includes(source) ? 'answer' : 'open';
