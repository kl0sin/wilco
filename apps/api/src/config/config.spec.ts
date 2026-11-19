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

  it('treats an empty WEB_DIST as unset', () => {
    expect(loadConfig({ ...valid, WEB_DIST: '' }).webDist).toBeUndefined();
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
});
