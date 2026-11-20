import { httpsImage } from './https-image.js';

describe('httpsImage', () => {
  it('keeps an https address', () => {
    expect(httpsImage('https://example.com/a.png')).toBe('https://example.com/a.png');
  });
  it.each([
    'http://example.com/a.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    '//example.com/a.png',
    'not an address',
    'https://',
    ' https://example.com/a.png',
    '',
    null,
    undefined,
  ])('sends %j as null', (image) => {
    expect(httpsImage(image)).toBeNull();
  });
});
