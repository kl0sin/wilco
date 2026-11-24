import { isContentHashed } from './static-web.module.js';

describe('isContentHashed', () => {
  it.each([
    'main-U5GEWEMS.js',
    'polyfills-7BEFMZ55.js',
    'styles-PWVFDC6D.css',
    'media/martian-mono-latin-wdth-normal-5B7MZNUA.woff2',
    'chunk-B1HDZ7GT.js',
    'chunk-u8I8U6q0.js',
    'chunk-3PyaFa1E.js',
    'chunk-C-JTNzxy.js',
    'chunk-CeUqLu-Y.js',
    'chunk-B_STlLx9.js',
    'chunk-BPfTBT3_.js',
    'chunk-qi2ewt62.js',
  ])('takes %s, a name the build emits, as hashed', (file) => {
    expect(isContentHashed(file)).toBe(true);
  });

  it.each([
    'index.html',
    'editor.css',
    'theme-boot.js',
    'favicon.svg',
    'provider-logo.svg',
    'chunk-settings.js',
    'chunk-my-theme.js',
    'a-my-theme.js',
    'main-u5gewems.js',
    'chunk-u8I8U6q0.css',
    'chunk-u8I8U6q0x.js',
    'media/chunk-u8I8U6q0.js',
    'assets/logo-ABCD1234.txt',
    'assets/chunk-u8I8U6q0.js',
  ])('does not take %s as hashed', (file) => {
    expect(isContentHashed(file)).toBe(false);
  });
});
