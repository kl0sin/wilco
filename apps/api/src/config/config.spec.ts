import { fileURLToPath } from 'node:url';
import { ConfigError, loadConfig } from './config.js';

const valid = { DATABASE_URL: 'postgres://wilco_app:secret@localhost:54320/wilco' };

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      port: 3000,
      nodeEnv: 'development',
      webDist: undefined,
    });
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

  it('rejects a database URL that is not PostgreSQL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://localhost/wilco' })).toThrow(ConfigError);
  });

  it('never prints the value of a variable', () => {
    expect.assertions(1);
    try {
      loadConfig({ DATABASE_URL: 'mysql://user:hunter2@localhost/wilco' });
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2');
    }
  });

  it('refuses a migration URL in the API environment', () => {
    expect(() =>
      loadConfig({
        ...valid,
        MIGRATION_DATABASE_URL: 'postgres://wilco_migrator:x@localhost/wilco',
      }),
    ).toThrow('MIGRATION_DATABASE_URL: must not be set for the API process');
  });
});
