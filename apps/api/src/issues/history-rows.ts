import type { Caller } from '../access/caller.js';

// A history value: JSON, and SQL null where there is none.
export const json = (value: unknown) => (value === null ? null : JSON.stringify(value));

// The caller columns of a history row. No id and no time: the database numbers the row and the trigger stamps the transaction's now().
export const actorColumns = (caller: Caller) => ({
  actor_kind: 'user',
  actor_id: caller.userId,
  via: caller.via,
  credential_kind: caller.credential.kind,
  credential_id: caller.credential.id,
  client_name: caller.clientName,
  request_id: caller.requestId,
});

// The system's columns of a history row (decision 17): no person, no credential, the automation channel, one request per settle.
export const systemColumns = (requestId: string) => ({
  actor_kind: 'system',
  actor_id: null,
  via: 'automation',
  credential_kind: null,
  credential_id: null,
  client_name: null,
  request_id: requestId,
});
