import { replyText } from './portal-mappers.js';

const own = '0190b5a0-0000-7000-8000-00000000000a';
const other = '0190b5a0-0000-7000-8000-00000000000b';

describe('replyText', () => {
  it("points a reply's own files at the portal and leaves any other file as its label", () => {
    expect(
      replyText(
        `See ![scan.png](/api/v1/attachments/${own}) and [log \\] 1.txt](/api/v1/attachments/${other}/download "x"), [web](https://example.com).`,
        new Set([own]),
      ),
    ).toBe(
      `See ![scan.png](/api/v1/portal/files/${own}) and log \\] 1.txt, [web](https://example.com).`,
    );
  });
});
