import { repliedMail, signInMail, solvedMail, welcomeMail } from './mail-texts.js';

const ORG = 'Harbor Systems';
const LINK = 'http://localhost:3000/support/sign-in/link?token=abc&as=lena%40northwind.example';

describe('mail texts', () => {
  it('words the sign-in link', () => {
    const mail = signInMail({ org: ORG, name: 'Lena P.', link: LINK });
    expect(mail.subject).toBe('Your link to sign in');
    expect(mail.text.split('\n\n')).toEqual([
      'Sign in to Harbor Systems support',
      'Hello Lena, here is your link. It works once, for 15 minutes.',
      `Sign in: ${LINK}`,
      'Did not ask for it? Ignore this email.',
      'Harbor Systems support',
    ]);
    expect(mail.html).toContain(`<a href="${LINK.replace('&', '&amp;')}">Sign in</a>`);
  });

  it('words the welcome', () => {
    const mail = welcomeMail({
      org: ORG,
      name: 'Kasia',
      company: 'Northwind Logistics',
      portal: 'http://localhost:3000/support',
      link: LINK,
    });
    expect(mail.subject).toBe('Harbor Systems support for Northwind Logistics');
    expect(mail.text).toContain('Hello Kasia');
    expect(mail.text).toContain(
      "Harbor Systems added you to its support for Northwind Logistics. Ask for help and follow your company's requests at http://localhost:3000/support.",
    );
    expect(mail.text).toContain(
      'The link in this email works once, for 15 minutes. After that, ask for a new one on the page.',
    );
  });

  it('words a reply with its text', () => {
    const mail = repliedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3 scanner offline',
      by: 'Piotr',
      reply: 'We restarted it.\nCan you check?',
      link: 'http://localhost:3000/support/requests/14',
    });
    expect(mail.subject).toBe('Request 14: Gate 3 scanner offline');
    expect(mail.text.split('\n\n')).toEqual([
      'Piotr replied',
      'We restarted it.\nCan you check?',
      'Open the request: http://localhost:3000/support/requests/14',
      "Signed out? Sign in and the link opens the request. Answer on the request's page; replying to this email does not reach the team.",
      'Harbor Systems support',
    ]);
  });

  it('words a solve, or a close, naming nobody', () => {
    const solved = solvedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3 scanner offline',
      closed: false,
      link: 'http://localhost:3000/support/requests/14',
    });
    expect(solved.subject).toBe('Request 14 is solved: Gate 3 scanner offline');
    expect(solved.text).toContain('Your request 14, “Gate 3 scanner offline”, is solved.');
    expect(solved.text).toContain('Need more help with it? Raise a new request in the portal.');
    const closed = solvedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3',
      closed: true,
      link: 'x',
    });
    expect(closed.subject).toBe('Request 14 is closed: Gate 3');
    expect(closed.text).toContain('Your request 14, “Gate 3”, is closed.');
  });

  it('escapes every value in the HTML, keeps a subject on one line, and tracks nothing', () => {
    const mail = repliedMail({
      org: 'A & B',
      number: 1,
      title: '<script>alert(1)</script>\r\nBcc: x@example.com',
      by: '<b>Piotr</b>',
      reply: '<img src=x onerror=alert(1)>',
      link: 'http://localhost:3000/support/requests/1?"x',
    });
    expect(mail.subject).toBe('Request 1: <script>alert(1)</script> Bcc: x@example.com');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toContain('<b>Piotr');
    expect(mail.html).toContain('&lt;b&gt;Piotr&lt;/b&gt; replied');
    expect(mail.html).toContain('A &amp; B support');
    expect(mail.html).toContain('href="http://localhost:3000/support/requests/1?&quot;x"');
    for (const each of [
      signInMail({ org: ORG, name: 'Lena', link: LINK }),
      solvedMail({ org: ORG, number: 1, title: 't', closed: false, link: LINK }),
    ])
      expect(each.html).not.toContain('<img');
  });
});
