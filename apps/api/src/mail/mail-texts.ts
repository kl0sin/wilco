import { escape, markdownHtml, markdownText } from './mail-markdown.js';

// The words of every mail wilco sends (Customer Service design, "Email"; the approved prototype's "The emails"): plain text with a light HTML version, one link each, the organisation's name, no tracking and no team member's address. Every value is escaped in the HTML; a quoted reply is its Markdown, drawn closed (`mail-markdown.ts`).
export type MailText = { subject: string; text: string; html: string };

// A subject is one line, whatever a title holds.
const line = (value: string): string => value.replace(/\s+/g, ' ').trim();

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';

// One mail from its parts: a heading, paragraphs (or a quoted reply's Markdown), one link with its label, a closing line, and the organisation.
function compose(
  org: string,
  subject: string,
  parts: {
    heading: string;
    lines: string[];
    quote?: string;
    link: { label: string; href: string };
    after: string;
  },
): MailText {
  const { heading, lines, quote, link, after } = parts;
  const sign = `${org} support`;
  const text = [
    heading,
    ...lines,
    ...(quote === undefined ? [] : [markdownText(quote)]),
    `${link.label}: ${link.href}`,
    after,
    sign,
  ].join('\n\n');
  const html = [
    '<!DOCTYPE html><html><body style="font-family: sans-serif; line-height: 1.5">',
    `<h2>${escape(heading)}</h2>`,
    ...lines.map((paragraph) => `<p>${escape(paragraph)}</p>`),
    ...(quote === undefined ? [] : [`<blockquote>${markdownHtml(quote)}</blockquote>`]),
    `<p><a href="${escape(link.href)}">${escape(link.label)}</a></p>`,
    `<p>${escape(after)}</p>`,
    `<p>${escape(sign)}</p>`,
    '</body></html>',
  ].join('\n');
  return { subject: line(subject), text, html };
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
    after: m.closed
      ? `Questions about it? Answer on the request until ${m.until}.`
      : `Still something wrong? Answer on the request until ${m.until}.`,
  });
}
