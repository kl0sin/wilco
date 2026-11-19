// Tokens and the other channels widen `via` and `credential.kind` in milestone 5.
export type RequestOrigin = {
  via: 'web';
  ip: string | null;
  userAgent: string | null;
  requestId: string;
};

export type Caller = RequestOrigin & {
  userId: string;
  credential: { kind: 'session'; id: string };
};
