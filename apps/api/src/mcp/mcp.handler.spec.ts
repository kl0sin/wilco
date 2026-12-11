import { serverInfo } from './mcp.handler.js';

describe('serverInfo', () => {
  it("names wilco with its icons and website on the install's own origin", () => {
    expect(serverInfo('https://wilco.example.com')).toEqual({
      name: 'wilco',
      title: 'wilco',
      version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      websiteUrl: 'https://wilco.example.com/',
      icons: [
        {
          src: 'https://wilco.example.com/icon-192.png',
          mimeType: 'image/png',
          sizes: ['192x192'],
        },
        {
          src: 'https://wilco.example.com/icon-512.png',
          mimeType: 'image/png',
          sizes: ['512x512'],
        },
        { src: 'https://wilco.example.com/favicon.svg', mimeType: 'image/svg+xml', sizes: ['any'] },
      ],
    });
  });

  it('keeps the port of the base URL', () => {
    const info = serverInfo('http://localhost:3000/');
    expect(info.websiteUrl).toBe('http://localhost:3000/');
    expect(info.icons?.map((icon) => icon.src)).toEqual([
      'http://localhost:3000/icon-192.png',
      'http://localhost:3000/icon-512.png',
      'http://localhost:3000/favicon.svg',
    ]);
  });
});
