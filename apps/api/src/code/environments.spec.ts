import { branchMatches } from './environments.service.js';

describe('an environment’s branch or pattern', () => {
  it('matches a name exactly', () => {
    expect(branchMatches('main', 'main')).toBe(true);
    expect(branchMatches('main', 'main2')).toBe(false);
    expect(branchMatches('main', 'feature/main')).toBe(false);
  });

  it('lets * stand for any characters but /', () => {
    expect(branchMatches('release/*', 'release/staging')).toBe(true);
    expect(branchMatches('release/*', 'release/')).toBe(true);
    expect(branchMatches('release/*', 'release/2.4/hotfix')).toBe(false);
    expect(branchMatches('release/*', 'hotfix/release/staging')).toBe(false);
    expect(branchMatches('*', 'main')).toBe(true);
    expect(branchMatches('*', 'feature/dsp-1')).toBe(false);
    expect(branchMatches('*/staging', 'release/staging')).toBe(true);
  });

  it('reads every other character as itself', () => {
    expect(branchMatches('v1.2', 'v1.2')).toBe(true);
    expect(branchMatches('v1.2', 'v1x2')).toBe(false);
    expect(branchMatches('a+b', 'a+b')).toBe(true);
    expect(branchMatches('a+b', 'aab')).toBe(false);
  });
});
