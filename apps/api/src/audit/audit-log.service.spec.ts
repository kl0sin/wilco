import {
  AUDIT_DETAIL_KEYS,
  type AuditAction,
  type AuditEntry,
  AuditLogService,
} from './audit-log.service.js';

const entry = (action: AuditAction, details: Record<string, unknown>) =>
  ({
    action,
    outcome: 'success',
    actor: { kind: 'system', userId: null, credential: null },
    origin: {
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: '019aa0c0-0000-7000-8000-0000000000c0',
      clientName: null,
    },
    details,
  }) as AuditEntry;

describe('audit details', () => {
  it('lists the keys each action may carry, and none is a name or an address', () => {
    expect(AUDIT_DETAIL_KEYS).toEqual({
      sign_in: ['method'],
      sign_in_rejected: ['reason', 'method', 'hostedDomain'],
      sign_out: [],
      user_role_changed: ['from', 'to'],
      user_disabled: ['tokensRevoked'],
      user_enabled: [],
      project_created: ['key', 'template'],
      token_created: ['scope', 'projectIds', 'expiresAt'],
      token_revoked: ['reason'],
    });
  });
  it.each<[AuditAction, Record<string, unknown>]>([
    ['user_disabled', { project: 'Fleet' }],
    ['sign_in', { method: 'dev', email: 'anna@example.com' }],
    ['project_created', { key: 'FLT', name: 'Fleet' }],
  ])(
    'refuses details of %s with a key it does not declare, before touching the database',
    async (action, details) => {
      const refused = new AuditLogService({} as never).record(entry(action, details));
      await expect(refused).rejects.toThrow(action);
      await expect(refused).rejects.not.toThrow(/Fleet|anna/);
    },
  );
});
