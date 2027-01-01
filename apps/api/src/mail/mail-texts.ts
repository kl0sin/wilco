import { escape, markdownHtml, markdownText } from './mail-markdown.js';

// The words of every mail wilco sends (Customer Service design, "Email"; email sign-in design, "The mails"): plain text with an HTML version, one link each, no tracking and no team member's address. Every value is escaped in the HTML; a quoted reply is its Markdown, drawn closed (`mail-markdown.ts`).
export type MailText = { subject: string; text: string; html: string };

// A subject is one line, whatever a title holds.
const line = (value: string): string => value.replace(/\s+/g, ' ').trim();

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';

// The mail's whole look (prototype email-sign-in, mail look 1: a white card on the canvas, as the sign-in page). Another look changes only this object.
const LOOK = {
  canvas: '#f6f7fa',
  card: '#ffffff',
  edge: '#e1e5ee',
  heading: '#0e1428',
  text: '#3a4359',
  quiet: '#545e76',
  button: '#0d1426',
  onButton: '#f4f6fa',
  mark: '#0e1428',
  cardPadding: '36px 32px 20px',
  headingFont: '800 30px/36px',
  buttonMargin: '26px 0 28px',
} as const;
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// wilco's mark drawn with two rounded cells: a mail loads nothing, so no picture.
const WILCO_MARK = `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="width:13px;height:7px;padding:0;font-size:0;line-height:0;background:${LOOK.mark};border-radius:13px 13px 0 0">&nbsp;</td><td style="width:11px;height:7px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td colspan="2" style="height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td colspan="2" style="padding:0 0 0 11px;font-size:0;line-height:0"><div style="width:13px;height:7px;background:${LOOK.mark};border-radius:0 0 13px 13px">&nbsp;</div></td></tr></table>`;

// The organisation's initials in a tile, for its customers.
function orgTile(org: string): string {
  const initials = org
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => String.fromCodePoint(word.codePointAt(0) ?? 32).toUpperCase())
    .join('');
  return `<div style="width:32px;height:32px;border-radius:7px;background:${LOOK.button};color:${LOOK.onButton};font:800 14px/32px ${SANS};text-align:center">${escape(initials)}</div>`;
}

type Parts = {
  // Who the mail is for: the team sees wilco's mark, a customer the organisation's.
  team?: boolean;
  // The line a mail list shows beside the subject; the first line of the text when not given.
  preview?: string;
  heading: string;
  lines: string[];
  quote?: string;
  link: { label: string; href: string };
  after: string;
  // The small line under the card; who the mail is from when not given.
  foot?: string;
};

// The one HTML template: tables and inline styles, nothing remote and no picture.
function htmlOf(org: string, subject: string, sign: string, parts: Parts): string {
  const { team, heading, lines, quote, link, after } = parts;
  const preview = parts.preview ?? lines[0] ?? line(markdownText(quote ?? '')).slice(0, 140);
  const paragraph = (text: string, style = ''): string =>
    `<p style="margin:0 0 16px;font:400 16px/25px ${SANS};color:${LOOK.text};${style}">${escape(text)}</p>`;
  return [
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:${LOOK.canvas}">`,
    `<div style="display:none;max-height:0;overflow:hidden">${escape(preview)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${LOOK.canvas}"><tr><td align="center" style="padding:36px 16px 48px">`,
    // Fixed, so a long word or a line of code in a reply never widens the mail past the screen.
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;table-layout:fixed;text-align:left">`,
    `<tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle">${team ? WILCO_MARK : orgTile(org)}</td><td style="vertical-align:middle;padding-left:10px;font:800 ${team ? 20 : 16}px/24px ${SANS};letter-spacing:-.01em;color:${LOOK.heading}">${team ? 'wilco' : escape(sign)}</td></tr></table></td></tr>`,
    `<tr><td style="background:${LOOK.card};border:1px solid ${LOOK.edge};border-radius:16px;padding:${LOOK.cardPadding};overflow-wrap:break-word">`,
    `<h1 style="margin:0 0 16px;font:${LOOK.headingFont} ${SANS};letter-spacing:-.025em;color:${LOOK.heading}">${escape(heading)}</h1>`,
    ...lines.map((text) => paragraph(text)),
    ...(quote === undefined
      ? []
      : [
          // The first block brings a margin of its own on top, which this box does not fold into the heading's.
          `<div style="margin-top:-16px;font:400 16px/25px ${SANS};color:${LOOK.text};overflow-x:auto">${markdownHtml(quote)}</div>`,
        ]),
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:${LOOK.buttonMargin}"><tr><td style="background:${LOOK.button};border-radius:999px"><a href="${escape(link.href)}" style="display:inline-block;padding:13px 28px;font:700 16px/22px ${SANS};color:${LOOK.onButton};text-decoration:none">${escape(link.label)}</a></td></tr></table>`,
    paragraph(after, `font-size:14px;line-height:21px;color:${LOOK.quiet}`),
    '</td></tr>',
    `<tr><td style="padding:18px 4px 0;font:400 13px/19px ${SANS};color:${LOOK.quiet}">${escape(parts.foot ?? sign)}</td></tr>`,
    '</table></td></tr></table></body></html>',
  ].join('\n');
}

// One mail from its parts: a heading, paragraphs (or a quoted reply's Markdown), one link with its label, a closing line, and who it is from.
function compose(org: string, subject: string, parts: Parts): MailText {
  const { team, heading, lines, quote, link, after } = parts;
  const sign = team ? `${org} runs on wilco` : `${org} support`;
  const text = [
    heading,
    ...lines,
    ...(quote === undefined ? [] : [markdownText(quote)]),
    `${link.label}: ${link.href}`,
    after,
    sign,
  ].join('\n\n');
  return { subject: line(subject), text, html: htmlOf(org, line(subject), sign, parts) };
}

// A team member's link (email sign-in design). `name` null: nobody is stored under the address yet.
export function teamSignInMail(m: { org: string; name: string | null; link: string }): MailText {
  const hello = firstName(m.name ?? '');
  return compose(m.org, 'Your link to sign in', {
    team: true,
    preview: 'It works once, for 15 minutes.',
    heading: `Sign in to ${m.org}`,
    lines: [`Hello${hello ? ` ${hello}` : ''}, here is your link. It works once, for 15 minutes.`],
    link: { label: 'Sign in', href: m.link },
    after: 'Did not ask for it? Ignore this email. Nobody gets in without it.',
  });
}

export function invitationMail(m: {
  org: string;
  by: string;
  signIn: string;
  link: string;
}): MailText {
  return compose(m.org, `${m.by} invited you to ${m.org}`, {
    team: true,
    preview: 'Open the link and tell the team your name.',
    heading: `${m.by} invited you to ${m.org}`,
    lines: [
      `${m.org} plans its work in wilco, an issue tracker. Open it and tell the team your name.`,
    ],
    link: { label: `Join ${m.org}`, href: m.link },
    after: `The link works once, for 7 days. After that, ask for a new one at ${m.signIn}.`,
  });
}

export function signInMail(m: { org: string; name: string; link: string }): MailText {
  return compose(m.org, 'Your link to sign in', {
    heading: `Sign in to ${m.org} support`,
    lines: [`Hello ${firstName(m.name)}, here is your link. It works once, for 15 minutes.`],
    link: { label: 'Sign in', href: m.link },
    after: 'Did not ask for it? Ignore this email.',
  });
}

export function welcomeMail(m: {
  org: string;
  name: string;
  company: string;
  portal: string;
  link: string;
}): MailText {
  return compose(m.org, `${m.org} support for ${m.company}`, {
    heading: `Hello ${firstName(m.name)}`,
    lines: [
      `${m.org} added you to its support for ${m.company}. Ask for help and follow your company's requests at ${m.portal}.`,
    ],
    link: { label: 'Sign in', href: m.link },
    after:
      'The link in this email works once, for 15 minutes. After that, ask for a new one on the page.',
  });
}

export function repliedMail(m: {
  org: string;
  number: number;
  title: string;
  by: string;
  reply: string;
  link: string;
}): MailText {
  return compose(m.org, `Request ${m.number}: ${m.title}`, {
    heading: `${m.by} replied`,
    lines: [],
    quote: m.reply,
    link: { label: 'Open the request', href: m.link },
    foot: `Request ${m.number}, ${m.title}`,
    after:
      "Signed out? Sign in and the link opens the request. Answer on the request's page; replying to this email does not reach the team.",
  });
}

// Names nobody and quotes nothing: the move may come from an internal note, a rule or a merge. `update`: a release's ship told it (solved-when-shipped design, "The mail"), naming no release; `until`: the last day the customer can still answer on the request ("Thu 31 Dec", a week to answer).
export function solvedMail(m: {
  org: string;
  number: number;
  title: string;
  closed: boolean;
  update: boolean;
  until: string;
  link: string;
}): MailText {
  const word = m.closed ? 'closed' : 'solved';
  return compose(m.org, `Request ${m.number} is ${word}: ${m.title}`, {
    heading: `Your request is ${word}`,
    lines: [
      `Your request ${m.number}, “${m.title}”, is ${word}.${m.update ? ' The fix is in today’s update.' : ''}`,
    ],
    link: { label: 'Open the request', href: m.link },
    foot: `Request ${m.number}, ${m.title}`,
    after: m.closed
      ? `Questions about it? Answer on the request until ${m.until}.`
      : `Still something wrong? Answer on the request until ${m.until}.`,
  });
}
