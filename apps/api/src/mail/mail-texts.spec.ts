import {
  invitationMail,
  repliedMail,
  signInMail,
  solvedMail,
  teamSignInMail,
  welcomeMail,
} from './mail-texts.js';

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
    expect(mail.html).toMatch(/<a href="[^"]*" style="[^"]*">Sign in<\/a>/);
    expect(mail.html).toContain(`href="${LINK.replace('&', '&amp;')}"`);
  });

  // Email sign-in design, "The mails": the prototype's words, wilco's mark, one button.
  it("words a team member's link, by name only when the person is stored", () => {
    const link = 'https://wilco.example.com/sign-in/link?token=abc&as=anna%40example.com';
    const mail = teamSignInMail({ org: ORG, name: 'Anna K.', link });
    expect(mail.subject).toBe('Your link to sign in');
    expect(mail.text.split('\n\n')).toEqual([
      'Sign in to Harbor Systems',
      'Hello Anna, here is your link. It works once, for 15 minutes.',
      `Sign in: ${link}`,
      'Did not ask for it? Ignore this email. Nobody gets in without it.',
      'Harbor Systems runs on wilco',
    ]);
    expect(mail.html).toContain('>wilco</td>');
    expect(mail.html).not.toContain('Harbor Systems support');
    expect(teamSignInMail({ org: ORG, name: null, link }).text).toContain('Hello, here is your');
  });

  it('words an invitation', () => {
    const link = 'https://wilco.example.com/sign-in/link?token=abc&as=ewa.n%40example.com&new=1';
    const mail = invitationMail({
      org: ORG,
      by: 'Anna K.',
      signIn: 'wilco.example.com/sign-in',
      link,
    });
    expect(mail.subject).toBe('Anna K. invited you to Harbor Systems');
    expect(mail.text.split('\n\n')).toEqual([
      'Anna K. invited you to Harbor Systems',
      'Harbor Systems plans its work in wilco, an issue tracker. Open it and tell the team your name.',
      `Join Harbor Systems: ${link}`,
      'The link works once, for 7 days. After that, ask for a new one at wilco.example.com/sign-in.',
      'Harbor Systems runs on wilco',
    ]);
  });

  it('names the request under a mail about it, escaped, in the HTML alone', () => {
    const mail = repliedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3 <offline>',
      by: 'Piotr',
      reply: 'Done.',
      link: LINK,
    });
    expect(mail.html).toContain('>Request 14, Gate 3 &lt;offline&gt;</td>');
    expect(mail.text.endsWith('Harbor Systems support')).toBe(true);
  });

  it('draws every mail with one button, nothing remote and no picture', () => {
    const link = 'https://wilco.example.com/x?a="><img src=y>&b=1';
    const href = 'href="https://wilco.example.com/x?a=&quot;&gt;&lt;img src=y&gt;&amp;b=1"';
    const org = 'Harbor <i>Systems</i>';
    for (const { html } of [
      signInMail({ org, name: 'Lena', link }),
      teamSignInMail({ org, name: '<b>Anna</b>', link }),
      invitationMail({ org, by: '<b>Anna</b>', signIn: 'wilco.example.com/sign-in', link }),
      welcomeMail({ org, name: 'Kasia', company: 'N', portal: 'the portal', link }),
      repliedMail({ org, number: 1, title: 't', by: 'Piotr', reply: 'Done.', link }),
    ]) {
      expect(html.match(/<a /g)).toHaveLength(1);
      expect(html).toContain(href);
      expect(html).not.toMatch(/<img|<i>|<b>|<link|<style|<script|url\(|\ssrc="/);
      expect(html.replace(href, '')).not.toMatch(/https?:/);
    }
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

  it("draws a reply's Markdown in the HTML, as the portal does, and reads it as plain words in the text (role scan 2026-12-20)", () => {
    const mail = repliedMail({
      org: ORG,
      number: 10,
      title: 'Driver app shows the wrong depot',
      by: 'Tom R.',
      reply: [
        'We moved the **home depot** of vans. Pull down on *Today*, then check `van_depot`.',
        '1. Open the app\n2. Tap Today',
        'See [the status page](https://status.saltmarsh.example), [pricing](https://saltmarsh.example/pricing), www.saltmarsh.example or mail help@saltmarsh.example. \\[support\\] Thanks &amp; bye.',
        '![the new header](/api/v1/attachments/019aa0c0-0000-7000-8000-000000000001)',
      ].join('\n\n'),
      link: 'http://localhost:3000/support/requests/10',
    });
    expect(mail.text.split('\n\n').slice(1, 5)).toEqual([
      'We moved the home depot of vans. Pull down on Today, then check van_depot.',
      '1. Open the app\n2. Tap Today',
      'See the status page (https://status.saltmarsh.example), pricing (https://saltmarsh.example/pricing), www.saltmarsh.example or mail help@saltmarsh.example. [support] Thanks & bye.',
      'the new header',
    ]);
    expect(mail.html).toContain('<strong>home depot</strong>');
    expect(mail.html).toContain('<em>Today</em>');
    expect(mail.html).toContain('<code>van_depot</code>');
    expect(mail.html).toMatch(/<ol>\s*<li>Open the app<\/li>\s*<li>Tap Today<\/li>\s*<\/ol>/);
    expect(mail.html).toContain(
      '<a href="https://status.saltmarsh.example">the status page</a>, <a href="https://saltmarsh.example/pricing">pricing</a>, <a href="http://www.saltmarsh.example">www.saltmarsh.example</a> or mail <a href="mailto:help@saltmarsh.example">help@saltmarsh.example</a>.',
    );
    expect(mail.html).toContain('[support] Thanks &amp; bye.');
    expect(mail.html).toContain('the new header');
    expect(mail.html).not.toMatch(/\*\*|pre-wrap|\/api\/v1\/attachments/);
  });

  it('words a solve, or a close, naming nobody', () => {
    const solved = solvedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3 scanner offline',
      closed: false,
      update: false,
      until: 'Thu 31 Dec',
      link: 'http://localhost:3000/support/requests/14',
    });
    expect(solved.subject).toBe('Request 14 is solved: Gate 3 scanner offline');
    expect(solved.text).toContain('Your request 14, “Gate 3 scanner offline”, is solved.');
    const closed = solvedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3',
      closed: true,
      update: false,
      until: 'Thu 31 Dec',
      link: 'x',
    });
    expect(closed.subject).toBe('Request 14 is closed: Gate 3');
    expect(closed.text).toContain('Your request 14, “Gate 3”, is closed.');
  });

  // Solved-when-shipped design, "The mail": a ship that told it says the fix came with today's update, in plain words.
  it('words a solve that came with an update', () => {
    const mail = solvedMail({
      org: ORG,
      number: 14,
      title: 'Route export leaves out the last stop',
      closed: false,
      update: true,
      until: 'Thu 31 Dec',
      link: 'http://localhost:3000/support/requests/14',
    });
    expect(mail.subject).toBe('Request 14 is solved: Route export leaves out the last stop');
    expect(mail.text.split('\n\n').slice(0, 2)).toEqual([
      'Your request is solved',
      'Your request 14, “Route export leaves out the last stop”, is solved. The fix is in today’s update.',
    ]);
    expect(mail.html).toContain(
      '>Your request 14, “Route export leaves out the last stop”, is solved. The fix is in today’s update.</p>',
    );
    for (const raw of ['**', '](', '#']) expect(mail.text).not.toContain(raw);
  });

  // A week to answer (solved-when-shipped design, "The mail"): the last line says until which day the customer can still answer on the request, solved or closed; no "raise a new request" while they can.
  it('ends a solve and a close with until when to answer', () => {
    const link = 'http://localhost:3000/support/requests/14';
    const solved = solvedMail({
      org: ORG,
      number: 14,
      title: 'Route export leaves out the last stop',
      closed: false,
      update: true,
      until: 'Thu 31 Dec',
      link,
    });
    expect(solved.text.split('\n\n')).toEqual([
      'Your request is solved',
      'Your request 14, “Route export leaves out the last stop”, is solved. The fix is in today’s update.',
      `Open the request: ${link}`,
      'Still something wrong? Answer on the request until Thu 31 Dec.',
      'Harbor Systems support',
    ]);
    expect(solved.html).toContain(
      '>Still something wrong? Answer on the request until Thu 31 Dec.</p>',
    );
    const closed = solvedMail({
      org: ORG,
      number: 14,
      title: 'Gate 3',
      closed: true,
      update: false,
      until: 'Thu 31 Dec',
      link,
    });
    expect(closed.text).toContain('Questions about it? Answer on the request until Thu 31 Dec.');
    expect(closed.html).toContain(
      '>Questions about it? Answer on the request until Thu 31 Dec.</p>',
    );
    for (const mail of [solved, closed]) {
      expect(mail.text).not.toContain('Raise a new request');
      for (const raw of ['**', '](', '#', '<']) expect(mail.text).not.toContain(raw);
      expect(mail.html).not.toMatch(/\*\*|\]\(|^#/m);
    }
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
    // The title too, and the initials.
    expect(mail.html).toContain('<title>Request 1: &lt;script&gt;');
    expect(mail.html).toContain('>A&amp;</div>');
    expect(mail.html).toContain('href="http://localhost:3000/support/requests/1?&quot;x"');
    for (const each of [
      signInMail({ org: ORG, name: 'Lena', link: LINK }),
      solvedMail({
        org: ORG,
        number: 1,
        title: 't',
        closed: false,
        update: true,
        until: 'Thu 31 Dec',
        link: LINK,
      }),
    ])
      expect(each.html).not.toContain('<img');
  });

  it("keeps a reply's Markdown closed in the HTML: raw HTML as text, links only to web and mail addresses, no picture", () => {
    const mail = repliedMail({
      org: ORG,
      number: 1,
      title: 't',
      by: 'Piotr',
      reply: [
        '[click](javascript:alert(1)) and [ours](/api/v1/attachments/x)',
        '![remote](https://evil.example/p.png)',
        '[quoted](https://ok.example "a\\" onmouseover=\\"alert(1)")',
        '[broken out](https://ok.example"onmouseover="alert(1))',
        '- <script>alert(1)</script>\n- <b>raw</b>',
        '<div onclick="x">block</div>',
        '- [ ] check the seal',
      ].join('\n\n'),
      link: LINK,
    });
    expect(mail.html).not.toMatch(
      /<img|<script|<b>|<div onclick|<input|javascript:|onmouseover="|onclick="|evil\.example/,
    );
    expect(mail.html).toContain('<li>[ ] check the seal</li>');
    expect(mail.html).toContain('click and ours');
    expect(mail.html).toContain('remote');
    expect(mail.html).toContain('<a href="https://ok.example">quoted</a>');
    expect(mail.html).toContain(
      '<a href="https://ok.example&quot;onmouseover=&quot;alert(1)">broken out</a>',
    );
    expect(mail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(mail.html).toContain('&lt;b&gt;raw&lt;/b&gt;');
    expect(mail.text).toContain('- <script>alert(1)</script>\n- <b>raw</b>');
    expect(mail.text).toContain('- [ ] check the seal');
  });

  it("escapes a picture's words once in the HTML, as the text part reads them", () => {
    const mail = repliedMail({
      org: ORG,
      number: 1,
      title: 't',
      by: 'Piotr',
      reply: '![Tom &amp; Jerry <b>at</b> the gate](/api/v1/attachments/x)',
      link: LINK,
    });
    expect(mail.html).toContain('Tom &amp; Jerry &lt;b&gt;at&lt;/b&gt; the gate');
    expect(mail.html).not.toContain('&amp;amp;');
    expect(mail.text).toContain('Tom & Jerry <b>at</b> the gate');
  });
});
