import { replyText, toPortalCompany } from './portal-mappers.js';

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

describe('toPortalCompany', () => {
  const people = ['Ewa N.', 'Jan S.', 'Lena P.', 'Maja W.', 'Olek B.'].map((name, i) => ({
    id: `p${i}`,
    name,
  }));
  it('says a company of one is alone, and names three others at most, never how many', () => {
    expect(toPortalCompany('Iza K.', people.slice(2, 3), 'p2')).toEqual({
      name: 'Iza K.',
      alone: true,
      others: [],
      more: false,
    });
    expect(toPortalCompany('Northwind', people.slice(0, 4), 'p2')).toEqual({
      name: 'Northwind',
      alone: false,
      others: ['Ewa N.', 'Jan S.', 'Maja W.'],
      more: false,
    });
    expect(toPortalCompany('Northwind', people, 'p2')).toMatchObject({
      others: ['Ewa N.', 'Jan S.', 'Maja W.'],
      more: true,
    });
  });
});
