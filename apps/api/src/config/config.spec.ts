import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfigError, EXAMPLE_SECRETS, loadConfig } from './config.js';

const valid = {
  DATABASE_URL: 'postgres://wilco_app:secret@localhost:54320/wilco',
  WILCO_BASE_URL: 'http://localhost:3000/',
  BETTER_AUTH_SECRET: 'fleet-test-secret-fleet-test-secret-01',
  ALLOWED_EMAIL_DOMAINS: 'Example.com, example.org',
  OWNER_EMAIL: 'Anna@Example.com',
  DEV_SIGN_IN: 'true',
};
const production = {
  ...valid,
  NODE_ENV: 'production',
  WILCO_BASE_URL: 'https://wilco.example.com',
  DEV_SIGN_IN: 'false',
  GOOGLE_CLIENT_ID: 'id',
  GOOGLE_CLIENT_SECRET: 'secret',
};
const REAL_HOST =
  'when NODE_ENV=production or WILCO_BASE_URL is not http on localhost, 127.0.0.1 or [::1]';
const failure = (env: NodeJS.ProcessEnv): string => {
  try {
    loadConfig(env);
    return '';
  } catch (error) {
    return (error as Error).message;
  }
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      database: { poolSize: 10, statementTimeoutMs: 15_000 },
      port: 3000,
      nodeEnv: 'development',
      webDist: undefined,
      baseUrl: 'http://localhost:3000',
      authSecret: valid.BETTER_AUTH_SECRET,
      allowedEmailDomains: ['example.com', 'example.org'],
      ownerEmail: 'anna@example.com',
      google: undefined,
      devSignIn: true,
      emailSignIn: false,
      public: false,
      clientDocuments: false,
      remoteImages: false,
      version: 'dev',
      updateCheck: true,
      trustedProxies: false,
      github: { url: 'https://github.com', apiUrl: 'https://api.github.com' },
      attachments: {
        dir: resolve('.data/attachments'),
        maxBytes: 25 * 1024 * 1024,
        minFreeBytes: 1024 * 1024 * 1024,
      },
      mail: undefined,
    });
  });

  // Email for Customer Service (Customer Service design, "Email"): both settings or neither.
  describe('mail', () => {
    const SMTP = 'smtps://user:pass@smtp.example:465';
    const FROM = 'Harbor Systems support <support@example.com>';
    it('takes SMTP_URL with MAIL_FROM', () => {
      expect(loadConfig({ ...production, SMTP_URL: SMTP, MAIL_FROM: FROM }).mail).toEqual({
        smtpUrl: SMTP,
        from: FROM,
      });
      expect(
        loadConfig({
          ...valid,
          SMTP_URL: 'smtp://smtp.example:587',
          MAIL_FROM: 'support@example.com',
        }).mail,
      ).toEqual({ smtpUrl: 'smtp://smtp.example:587', from: 'support@example.com' });
    });
    it('refuses one without the other, naming the other', () => {
      expect(failure({ ...production, SMTP_URL: SMTP })).toBe(
        'MAIL_FROM: is required when SMTP_URL is set',
      );
      expect(failure({ ...production, MAIL_FROM: FROM })).toBe(
        'SMTP_URL: is required when MAIL_FROM is set',
      );
    });
    it('takes log: only with the development sign-in, and never echoes a value', () => {
      expect(loadConfig({ ...valid, SMTP_URL: 'log:', MAIL_FROM: FROM }).mail).toEqual({
        smtpUrl: 'log:',
        from: FROM,
      });
      expect(failure({ ...production, SMTP_URL: 'log:', MAIL_FROM: FROM })).toBe(
        'SMTP_URL: must not be log: unless DEV_SIGN_IN=true',
      );
      expect(failure({ ...production, SMTP_URL: 'https://hunter2@x', MAIL_FROM: FROM })).toBe(
        'SMTP_URL: must start with smtp:// or smtps://, or be log: in development',
      );
      expect(failure({ ...production, SMTP_URL: SMTP, MAIL_FROM: 'hunter2' })).toBe(
        'MAIL_FROM: must be an address, such as Support <support@example.com>',
      );
    });
    // Email sign-in design, "Turning it on": a switch of its own, which counts as a way in and needs mail.
    it('turns the sign-in by email on only when asked, and with mail', () => {
      const noGoogle = {
        ...production,
        GOOGLE_CLIENT_ID: undefined,
        GOOGLE_CLIENT_SECRET: undefined,
      };
      const on = loadConfig({
        ...noGoogle,
        EMAIL_SIGN_IN: 'true',
        SMTP_URL: SMTP,
        MAIL_FROM: FROM,
      });
      expect([on.emailSignIn, on.google, on.devSignIn]).toEqual([true, undefined, false]);
      // Mail alone opens no second way in, and is no way in by itself.
      expect(loadConfig({ ...production, SMTP_URL: SMTP, MAIL_FROM: FROM }).emailSignIn).toBe(
        false,
      );
      expect(failure({ ...noGoogle, SMTP_URL: SMTP, MAIL_FROM: FROM })).toContain(
        'no sign-in method is on: set EMAIL_SIGN_IN=true',
      );
      expect(failure({ ...noGoogle, EMAIL_SIGN_IN: 'true' })).toBe(
        'EMAIL_SIGN_IN: needs SMTP_URL and MAIL_FROM',
      );
      expect(failure({ ...production, EMAIL_SIGN_IN: 'yes' })).toBe(
        'EMAIL_SIGN_IN: must be true or false',
      );
    });
    it.each(['gmail.com', 'example.com, GoogleMail.com'])(
      'refuses %s as an allowed domain once a link by email opens it to everyone',
      (ALLOWED_EMAIL_DOMAINS) => {
        const env = { ...valid, ALLOWED_EMAIL_DOMAINS, OWNER_EMAIL: 'anna@gmail.com' };
        const owner = ALLOWED_EMAIL_DOMAINS.startsWith('example')
          ? { OWNER_EMAIL: 'anna@example.com' }
          : {};
        const mail = { SMTP_URL: SMTP, MAIL_FROM: FROM };
        expect(failure({ ...env, ...owner, ...mail, EMAIL_SIGN_IN: 'true' })).toBe(
          'ALLOWED_EMAIL_DOMAINS: must not list gmail.com or googlemail.com while EMAIL_SIGN_IN=true: anyone can get an address there, and would get in',
        );
        // With Google alone such a domain lets nobody in: Google names no hosted domain for a Gmail account.
        expect(loadConfig({ ...env, ...owner, ...mail }).emailSignIn).toBe(false);
      },
    );
  });
  it('reads the attachments limit in MB, 1 to 1024, and the directory as an absolute path', () => {
    expect(
      loadConfig({ ...valid, ATTACHMENT_MAX_MB: '2', ATTACHMENTS_DIR: '/data/attachments' })
        .attachments,
    ).toEqual({
      dir: '/data/attachments',
      maxBytes: 2 * 1024 * 1024,
      minFreeBytes: 1024 * 1024 * 1024,
    });
    for (const value of ['0', '1025', '2.5', 'many'])
      expect(failure({ ...valid, ATTACHMENT_MAX_MB: value })).toBe(
        'ATTACHMENT_MAX_MB: must be a whole number of MB from 1 to 1024',
      );
  });
  it('reads the free space uploads leave on the attachments disk in whole MB, 0 for none', () => {
    expect(loadConfig({ ...valid, ATTACHMENTS_MIN_FREE_MB: '0' }).attachments.minFreeBytes).toBe(0);
    for (const value of ['-1', '2.5', 'many'])
      expect(failure({ ...valid, ATTACHMENTS_MIN_FREE_MB: value })).toBe(
        'ATTACHMENTS_MIN_FREE_MB: must be a whole number of MB from 0 to 1000000000',
      );
  });
  it('reads WILCO_PUBLIC as true or false', () => {
    expect(loadConfig({ ...valid, WILCO_PUBLIC: 'true' }).public).toBe(true);
    expect(loadConfig({ ...valid, WILCO_PUBLIC: 'false' }).public).toBe(false);
  });
  it('reads WILCO_REMOTE_IMAGES as true or false, off by default', () => {
    expect(loadConfig(valid).remoteImages).toBe(false);
    expect(loadConfig({ ...valid, WILCO_REMOTE_IMAGES: 'true' }).remoteImages).toBe(true);
  });
  it('reads WILCO_MCP_CIMD, on unless set to false', () => {
    expect(loadConfig(valid).clientDocuments).toBe(false);
    expect(loadConfig({ ...valid, WILCO_PUBLIC: 'true' }).clientDocuments).toBe(true);
    expect(loadConfig({ ...valid, WILCO_MCP_CIMD: 'true' }).clientDocuments).toBe(true);
    expect(
      loadConfig({ ...valid, WILCO_PUBLIC: 'true', WILCO_MCP_CIMD: 'false' }).clientDocuments,
    ).toBe(false);
  });
  it('reads WILCO_VERSION, dev when it is not set', () => {
    expect(loadConfig(valid).version).toBe('dev');
    expect(loadConfig({ ...valid, WILCO_VERSION: '0.1.1' }).version).toBe('0.1.1');
  });
  it('reads from WILCO_IMAGE whether the image is pinned to a full version, unknown without it', () => {
    const pinned = (image: string | undefined) =>
      loadConfig({ ...valid, WILCO_IMAGE: image }).imagePinned;
    for (const image of [
      'ghcr.io/kl0sin/wilco:0.1.1',
      'registry.example.com:5000/wilco:0.2.10',
      // A digest after the tag pins to that tag's version too.
      `ghcr.io/kl0sin/wilco:0.1.2@sha256:${'a'.repeat(64)}`,
    ])
      expect(pinned(image)).toBe(true);
    for (const image of ['ghcr.io/kl0sin/wilco:0.1', 'wilco:dev', 'wilco:latest', 'wilco'])
      expect(pinned(image)).toBe(false);
    // Not set (0.1.0's compose.yml), or a bare digest that names no version: unknown.
    for (const image of [undefined, '', `ghcr.io/kl0sin/wilco@sha256:${'a'.repeat(64)}`])
      expect(pinned(image)).toBeUndefined();
  });
  it('reads WILCO_UPDATE_CHECK, on unless set to false', () => {
    expect(loadConfig(valid).updateCheck).toBe(true);
    expect(loadConfig({ ...valid, WILCO_UPDATE_CHECK: 'false' }).updateCheck).toBe(false);
    expect(loadConfig({ ...valid, WILCO_UPDATE_CHECK: 'true' }).updateCheck).toBe(true);
    expect(
      loadConfig({ ...valid, WILCO_PUBLIC: 'true', WILCO_UPDATE_CHECK: 'false' }).updateCheck,
    ).toBe(false);
  });
  it('reads GitHub from GITHUB_URL and GITHUB_API_URL, without a trailing slash', () => {
    expect(
      loadConfig({
        ...valid,
        GITHUB_URL: 'http://127.0.0.1:4911/',
        GITHUB_API_URL: 'http://127.0.0.1:4911/api/',
      }).github,
    ).toEqual({ url: 'http://127.0.0.1:4911', apiUrl: 'http://127.0.0.1:4911/api' });
  });
  it('names every missing sign-in setting at once', () => {
    const message = failure({ DATABASE_URL: valid.DATABASE_URL });
    for (const name of ['WILCO_BASE_URL', 'BETTER_AUTH_SECRET', 'OWNER_EMAIL'])
      expect(message).toContain(name);
  });
  it('lets ALLOWED_EMAIL_DOMAINS be left out or blank', () => {
    const { ALLOWED_EMAIL_DOMAINS: _domains, ...withoutDomains } = valid;
    expect(loadConfig(withoutDomains).allowedEmailDomains).toEqual([]);
    expect(loadConfig({ ...valid, ALLOWED_EMAIL_DOMAINS: '' }).allowedEmailDomains).toEqual([]);
    expect(loadConfig({ ...valid, ALLOWED_EMAIL_DOMAINS: '  ' }).allowedEmailDomains).toEqual([]);
  });
  it('wants OWNER_EMAIL in a listed domain only when domains are set', () => {
    expect(
      loadConfig({ ...valid, ALLOWED_EMAIL_DOMAINS: undefined, OWNER_EMAIL: 'anna@gmail.com' })
        .ownerEmail,
    ).toBe('anna@gmail.com');
    expect(
      failure({ ...valid, ALLOWED_EMAIL_DOMAINS: 'example.com', OWNER_EMAIL: 'anna@gmail.com' }),
    ).toContain('OWNER_EMAIL: must have a domain listed in ALLOWED_EMAIL_DOMAINS');
  });
  it('wants OWNER_EMAIL in plain ASCII, which the address key can match', () => {
    expect(
      failure({ ...valid, ALLOWED_EMAIL_DOMAINS: undefined, OWNER_EMAIL: 'jań@gmail.com' }),
    ).toContain('OWNER_EMAIL: must be a plain ASCII address');
  });
  it.each<[name: string, values: string[]]>([
    [
      'WILCO_BASE_URL',
      [
        'localhost:3000',
        'ftp://localhost',
        'http://localhost:3000/wilco',
        'http://localhost:3000/?a=1',
        'http://anna:pw@localhost:3000',
      ],
    ],
    ['BETTER_AUTH_SECRET', ['too-short', 'better-auth-secret-12345678901234567890']],
    ['ALLOWED_EMAIL_DOMAINS', [' , ', 'example.com,not a domain', 'localhost']],
    ['OWNER_EMAIL', ['anna', 'anna@example.net', 'anna@example.com.example.net']],
    ['DEV_SIGN_IN', ['yes']],
    ['WILCO_PUBLIC', ['yes', '1']],
    ['WILCO_MCP_CIMD', ['yes', 'on']],
    ['WILCO_REMOTE_IMAGES', ['yes', '1']],
    ['WILCO_UPDATE_CHECK', ['yes', 'off']],
    ['TRUSTED_PROXIES', ['true', 'everyone', '10.0.0.0/99', '-1']],
    ['GITHUB_URL', ['github.com', 'ftp://github.com', 'https://anna:pw@github.com']],
    ['GITHUB_API_URL', ['api.github.com', 'https://api.github.com/?a=1']],
  ])('rejects bad values of %s', (name, values) => {
    for (const value of values) expect(failure({ ...valid, [name]: value }), value).toContain(name);
  });
  it('wants https and no development sign-in in production', () => {
    expect(loadConfig(production).baseUrl).toBe('https://wilco.example.com');
    expect(failure({ ...production, WILCO_BASE_URL: 'http://wilco.example.com' })).toContain(
      'WILCO_BASE_URL',
    );
    const message = failure({ ...production, DEV_SIGN_IN: 'true' });
    expect(message).toContain('DEV_SIGN_IN');
    expect(message).toContain('production');
  });
  // What deploy/compose.yml passes on for an install with no Google client.
  it('starts a production install on the sign-in by email alone, with empty Google settings', () => {
    const config = loadConfig({
      ...valid,
      NODE_ENV: 'production',
      WILCO_BASE_URL: 'https://wilco.example.com',
      DATABASE_URL: 'postgres://wilco_app:0f3c9a71@db:5432/wilco',
      BETTER_AUTH_SECRET: 'k'.repeat(44),
      ALLOWED_EMAIL_DOMAINS: '',
      DEV_SIGN_IN: undefined,
      EMAIL_SIGN_IN: 'true',
      SMTP_URL: 'smtps://user:pass@smtp.example:465',
      MAIL_FROM: 'Wilco <wilco@example.com>',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
    });
    expect([config.emailSignIn, config.google, config.devSignIn]).toEqual([true, undefined, false]);
  });

  it('takes Google credentials as a pair, and refuses to start with no sign-in method', () => {
    expect(failure({ ...valid, GOOGLE_CLIENT_ID: 'id' })).toContain('GOOGLE_CLIENT_SECRET');
    expect(failure({ ...valid, GOOGLE_CLIENT_SECRET: 'secret' })).toContain('GOOGLE_CLIENT_ID');
    expect(loadConfig(production).google).toEqual({ clientId: 'id', clientSecret: 'secret' });
    expect(failure({ ...valid, DEV_SIGN_IN: 'false' })).toContain('sign-in method');
  });
  it('reads the trusted proxies as Express wants them', () => {
    expect(loadConfig({ ...valid, TRUSTED_PROXIES: '1' }).trustedProxies).toBe(1);
    expect(
      loadConfig({ ...valid, TRUSTED_PROXIES: 'loopback, 10.0.0.0/8, 2001:db8::/32' })
        .trustedProxies,
    ).toEqual(['loopback', '10.0.0.0/8', '2001:db8::/32']);
  });
  it('treats an empty sign-in value as unset', () => {
    const config = loadConfig({
      ...valid,
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      TRUSTED_PROXIES: '',
    });
    expect([config.google, config.trustedProxies]).toEqual([undefined, false]);
    expect(failure({ ...valid, DEV_SIGN_IN: '' })).toContain('sign-in method');
    expect(failure({ ...valid, WILCO_BASE_URL: '' })).toContain('WILCO_BASE_URL');
  });

  it('treats an empty value as unset', () => {
    expect(
      loadConfig({ ...valid, PORT: '', NODE_ENV: '', WEB_DIST: '', MIGRATION_DATABASE_URL: '' }),
    ).toEqual(loadConfig(valid));
  });

  it('accepts a WEB_DIST that holds index.html', () => {
    const webDist = fileURLToPath(new URL('../../test/fixtures/web', import.meta.url));
    expect(loadConfig({ ...valid, WEB_DIST: webDist }).webDist).toBe(webDist);
  });

  it.each([
    ['a directory without index.html', fileURLToPath(new URL('.', import.meta.url))],
    ['a missing path', '/nonexistent/wilco-web'],
    ['a file', fileURLToPath(new URL('../../test/fixtures/web/index.html', import.meta.url))],
  ])('refuses a WEB_DIST that is %s', (_label, webDist) => {
    expect(() => loadConfig({ ...valid, WEB_DIST: webDist })).toThrow(
      'WEB_DIST: must be a directory that contains index.html',
    );
  });

  it('names every bad variable, not only the first', () => {
    const run = () => loadConfig({ PORT: 'eighty', NODE_ENV: 'staging' });
    expect(run).toThrow(ConfigError);
    try {
      run();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('PORT');
      expect(message).toContain('NODE_ENV');
    }
  });

  it('takes the pool size and the statement timeout, and refuses them outside their range', () => {
    expect(
      loadConfig({ ...valid, DATABASE_POOL_SIZE: '25', DATABASE_STATEMENT_TIMEOUT_SECONDS: '60' })
        .database,
    ).toEqual({ poolSize: 25, statementTimeoutMs: 60_000 });
    for (const [name, value] of [
      ['DATABASE_POOL_SIZE', '0'],
      ['DATABASE_POOL_SIZE', '101'],
      ['DATABASE_STATEMENT_TIMEOUT_SECONDS', '0'],
      ['DATABASE_STATEMENT_TIMEOUT_SECONDS', '1.5'],
    ] as const)
      expect(failure({ ...valid, [name]: value }), `${name}=${value}`).toMatch(
        new RegExp(`^${name}: must be a whole number`),
      );
  });

  it('rejects a database URL that is not PostgreSQL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://localhost/wilco' })).toThrow(ConfigError);
  });

  it('never prints the value of a variable', () => {
    const message = failure({
      ...valid,
      BETTER_AUTH_SECRET: 'hunter2hunter2',
      OWNER_EMAIL: 'tom@example.net',
      GOOGLE_CLIENT_SECRET: 'google-secret-value',
      WILCO_BASE_URL: 'http://anna:pw@localhost:3000',
    });
    for (const value of ['hunter2', 'tom@example.net', 'google-secret-value', 'anna:pw'])
      expect(message).not.toContain(value);
  });

  it('refuses a migration URL in the API environment', () => {
    expect(() =>
      loadConfig({
        ...valid,
        MIGRATION_DATABASE_URL: 'postgres://wilco_migrator:x@localhost/wilco',
      }),
    ).toThrow('MIGRATION_DATABASE_URL: must not be set for the API process');
  });

  it('refuses the variables Better Auth would read past the settings, all at once and without their values', () => {
    const message = failure({
      ...valid,
      BETTER_AUTH_SECRETS: '1:rotated-secret-value-rotated-secret-value',
      BETTER_AUTH_TRUSTED_ORIGINS: 'https://example.net',
      BETTER_AUTH_TELEMETRY_ENDPOINT: 'https://telemetry.example.net',
    });
    expect(message.split('\n')).toEqual(
      expect.arrayContaining([
        'BETTER_AUTH_SECRETS: must not be set',
        'BETTER_AUTH_TRUSTED_ORIGINS: must not be set',
        'BETTER_AUTH_TELEMETRY_ENDPOINT: must not be set',
      ]),
    );
    for (const value of ['rotated-secret-value', 'example.net'])
      expect(message).not.toContain(value);
  });

  it.each(['BETTER_AUTH_SECRETS', 'BETTER_AUTH_TRUSTED_ORIGINS', 'BETTER_AUTH_TELEMETRY_ENDPOINT'])(
    'refuses %s on its own',
    (name) => {
      expect(() => loadConfig({ ...valid, [name]: 'x' })).toThrow(`${name}: must not be set`);
    },
  );

  it.each([
    'https://wilco.example.com',
    'https://localhost',
    'http://wilco.lan',
    'http://10.0.0.5:3000',
  ])('refuses the development sign-in on %s', (base) => {
    expect(failure({ ...valid, WILCO_BASE_URL: base }).split('\n')).toEqual([
      'DEV_SIGN_IN: must not be true unless WILCO_BASE_URL is http on localhost, 127.0.0.1 or [::1]',
    ]);
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3100', 'http://[::1]:4200'])(
    'takes the development sign-in on %s',
    (base) => {
      expect(loadConfig({ ...valid, WILCO_BASE_URL: base }).devSignIn).toBe(true);
    },
  );

  it('takes a real host without the development sign-in outside production', () => {
    expect(
      loadConfig({ ...production, NODE_ENV: 'development', DEV_SIGN_IN: 'false' }).devSignIn,
    ).toBe(false);
  });

  it('knows every example secret of the repository', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    const selfHost = new URL('../../../../docs/self-host/', import.meta.url);
    const text = [
      '../../../../docker-compose.yml',
      '../../../../CONTRIBUTING.md',
      ...readdirSync(selfHost).map((file) => `../../../../docs/self-host/${file}`),
      '../../test/support/env.ts',
    ]
      .map(read)
      .join('\n');
    const found = [
      ...text.matchAll(/(?:_SECRET|_PASSWORD)['"]?[=:] ?['"]?([^\s'"]+)/g),
      ...text.matchAll(/postgres(?:ql)?:\/\/[^:@\s]+:([^@\s]+)@/g),
      // The settings table of docs/self-host/settings.md: "Example `value`" in a secret's row.
      ...text.matchAll(/^\| `\w+_SECRET` [^\n]*Example `([^`]+)`/gm),
    ].map((match) => match[1]);
    expect(found.length).toBeGreaterThan(5);
    for (const secret of found) expect(EXAMPLE_SECRETS).toContain(secret);
  });

  it('knows an example password also when it is percent-encoded', () => {
    for (const password of ['hunter2', 'wilco%5Fapp', 'hunter%32']) {
      expect(
        failure({
          ...production,
          DATABASE_URL: `postgres://wilco_app:${password}@db.example.com/wilco`,
        }),
        password,
      ).toContain('DATABASE_URL: must not use an example password');
    }
    expect(
      failure({
        ...production,
        DATABASE_URL: 'postgres://wilco_app:%E0%A4%A@db.example.com/wilco',
      }),
    ).not.toContain('example password');
  });

  it.each([...EXAMPLE_SECRETS])('refuses the example secret %s on a real host', (secret) => {
    // A short one would be refused as BETTER_AUTH_SECRET for its length anyway.
    const long = secret.length >= 32;
    const env = {
      ...production,
      ...(long ? { BETTER_AUTH_SECRET: secret } : {}),
      GOOGLE_CLIENT_SECRET: secret,
      DATABASE_URL: `postgres://wilco_app:${secret}@db.example.com/wilco`,
    };
    const example = `must not be an example value from this repository ${REAL_HOST}`;
    const lines = [
      ...(long ? [`BETTER_AUTH_SECRET: ${example}`] : []),
      `GOOGLE_CLIENT_SECRET: ${example}`,
      `DATABASE_URL: must not use an example password from this repository ${REAL_HOST}`,
    ];
    expect(failure(env).split('\n')).toEqual(lines);
    // Not production, but an https address or a host other than this computer is still a real host.
    expect(failure({ ...env, NODE_ENV: 'development' }).split('\n')).toEqual(lines);
    expect(
      failure({ ...env, NODE_ENV: 'development', WILCO_BASE_URL: 'http://wilco.lan' }).split('\n'),
    ).toEqual(lines);
    // A development instance on this computer may use them, as the compose file does.
    expect(() =>
      loadConfig({ ...env, NODE_ENV: 'development', WILCO_BASE_URL: 'http://localhost:3000' }),
    ).not.toThrow();
    // The test suites start real hosts with the test settings; the API process refuses NODE_ENV=test (main.ts).
    expect(() => loadConfig({ ...env, NODE_ENV: 'test' })).not.toThrow();
  });
});
