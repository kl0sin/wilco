// The page `GET /api/v1/code/github/connect` sends (connect page, option B "Sign-in stage", github-polish prototype `connect/b.html`): sign-in's four still rings and one signal behind its 440 card, the heading in Big Shoulders and the words in Instrument Sans, from `/fonts/` (copied there at build without a hash, angular.json), light or dark from the app's stored theme (`wilco.theme`, same origin) else the system's. Its one script, by nonce, sets the theme, posts the form to GitHub and after 5 s says GitHub is slow; without script the button shows from the start. The signal starts at 0.6 s, so a quick hand-off shows a still page; none under reduced motion. The colours are the app's tokens (tokens.css), written out: this page loads no stylesheet.

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The lockup: the mark and the wordmark as paths, as the sidebar draws them. */
const LOCKUP = `<svg class="lockup" role="img" aria-label="wilco" viewBox="0 -80 320.11 81"><path transform="translate(-6.122448979591837 -78.9795918367347) scale(4.081632653061225)" d="M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z"/><path transform="translate(107.11428571428571 0)" d="M9.1 0 1.2 -60H15.4L17.9 -29.85L18.95 -10.25H22.95L23.4 -29.85L26.2 -59.95H49.6L52.35 -29.85L52.95 -10.25H56.65L57.7 -29.85L60.4 -60H74.55L66.45 0H42.75L40.9 -23.35L40 -49.7H35.8L34.9 -23.35L33.2 0ZM80.4 -69.2V-80H94.7V-69.2ZM80.65 0V-60H94.5V0ZM104.15 0V-80H118.05V0ZM150.65 -37.25Q150.7 -38.35 150.73 -39.95Q150.75 -41.55 150.73 -43.15Q150.7 -44.75 150.65 -45.8Q150.5 -48.25 149.38 -49.4Q148.25 -50.55 144.9 -50.55Q141.75 -50.55 140.48 -49.45Q139.2 -48.35 139.1 -45.8Q138.95 -41.3 138.88 -37.4Q138.8 -33.5 138.8 -29.85Q138.8 -26.2 138.88 -22.48Q138.95 -18.75 139.1 -14.55Q139.2 -11.85 140.55 -10.65Q141.9 -9.45 145.1 -9.45Q148.3 -9.45 149.4 -10.73Q150.5 -12 150.65 -14.65Q150.75 -16.25 150.75 -18.15Q150.75 -20.05 150.65 -22.95H164.45Q164.6 -22.15 164.62 -19.98Q164.65 -17.8 164.55 -16.1Q164.15 -7 159.6 -3.02Q155.05 0.95 145.1 0.95Q134.55 0.95 130.03 -3.1Q125.5 -7.15 124.95 -16.1Q124.8 -18.6 124.75 -22.43Q124.7 -26.25 124.7 -30.4Q124.7 -34.55 124.78 -38.1Q124.85 -41.65 124.95 -43.7Q125.6 -53 130.25 -56.98Q134.9 -60.95 144.9 -60.95Q155 -60.95 159.57 -57.08Q164.15 -53.2 164.55 -44.25Q164.65 -42.55 164.62 -40.23Q164.6 -37.9 164.45 -37.25ZM192.3 0.95Q185 0.95 180.62 -0.95Q176.25 -2.85 174.2 -7.08Q172.15 -11.3 171.75 -18.2Q171.65 -20.3 171.6 -23.4Q171.55 -26.5 171.55 -29.98Q171.55 -33.45 171.6 -36.6Q171.65 -39.75 171.75 -41.85Q172.2 -48.85 174.28 -53.05Q176.35 -57.25 180.68 -59.1Q185 -60.95 192.3 -60.95Q199.7 -60.95 204.03 -59Q208.35 -57.05 210.4 -52.85Q212.45 -48.65 212.75 -41.85Q212.85 -39.8 212.93 -36.62Q213 -33.45 213 -30Q213 -26.55 212.93 -23.45Q212.85 -20.35 212.75 -18.2Q212.4 -11.3 210.35 -7.08Q208.3 -2.85 203.98 -0.95Q199.65 0.95 192.3 0.95ZM192.3 -9.45Q195.8 -9.45 197.25 -10.83Q198.7 -12.2 198.75 -14.75Q198.9 -19.15 198.98 -22.98Q199.05 -26.8 199.05 -30.38Q199.05 -33.95 198.98 -37.62Q198.9 -41.3 198.75 -45.35Q198.7 -47.9 197.25 -49.23Q195.8 -50.55 192.3 -50.55Q188.9 -50.55 187.35 -49.12Q185.8 -47.7 185.7 -45.35Q185.55 -42.05 185.5 -38.4Q185.45 -34.75 185.45 -30.83Q185.45 -26.9 185.53 -22.85Q185.6 -18.8 185.7 -14.75Q185.85 -12.15 187.38 -10.8Q188.9 -9.45 192.3 -9.45Z"/></svg>`;

export function connectPage(page: {
  action: string;
  manifest: string;
  account: string | undefined;
  nonce: string;
}): string {
  const confirm =
    page.account === undefined
      ? 'Confirm wilco’s app there. You come back here after.'
      : `Confirm wilco’s app for <b>${escape(page.account)}</b> there. You come back here after.`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Taking you to GitHub</title>
<script nonce="${page.nonce}">
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  try {
    var theme = localStorage.getItem('wilco.theme');
    if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
  } catch (e) {}
  setTimeout(function () { root.classList.add('slow'); }, 5000);
  document.addEventListener('DOMContentLoaded', function () { document.getElementById('manifest').submit(); });
})();
</script>
<style>
@font-face { font-family: 'Instrument Sans Variable'; font-weight: 400 700; font-stretch: 75% 100%; font-display: block; src: url(/fonts/instrument-sans-latin-wdth-normal.woff2) format('woff2-variations'); }
@font-face { font-family: 'Big Shoulders Variable'; font-weight: 100 900; font-display: block; src: url(/fonts/big-shoulders-latin-wght-normal.woff2) format('woff2-variations'); }
:root { --canvas: #f6f7fa; --card: #fff; --text: #0e1428; --text2: #3a4359; --ink: #0d1426; --on-ink: #f4f6fa; --accent: #ff4f00; --card-shadow: 0 0 0 1px #0e142814, 0 1px 2px #0e14280a; color-scheme: light; }
:root[data-theme='dark'] { --canvas: #0d1324; --card: #18213a; --text: #eaeef8; --text2: #bac2d6; --ink: #33416a; --on-ink: #f1f4fb; --accent: #ff6420; --card-shadow: 0 0 0 1px #ffffff14; color-scheme: dark; }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { --canvas: #0d1324; --card: #18213a; --text: #eaeef8; --text2: #bac2d6; --ink: #33416a; --on-ink: #f1f4fb; --accent: #ff6420; --card-shadow: 0 0 0 1px #ffffff14; color-scheme: dark; } }
html, body { margin: 0; }
body { position: relative; min-height: 100dvh; display: grid; grid-template-rows: auto 1fr; background: var(--canvas); color: var(--text); font: 400 15px/24px 'Instrument Sans Variable', system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
.top { position: relative; z-index: 1; padding: 20px 24px; }
.lockup { display: block; height: 28px; width: auto; fill: currentColor; }
.stage { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
.rings { position: absolute; left: 50%; top: 50%; width: 1400px; height: 1400px; transform: translate(-50%, -50%); }
.rings circle { fill: none; stroke: var(--accent); stroke-width: 1.5px; }
.ring { stroke-opacity: 0.05; }
.pulse { opacity: 0; transform-origin: 700px 700px; animation: pulse 2.4s linear 0.6s infinite; }
@keyframes pulse { 0% { transform: scale(0.18); opacity: 0; } 10% { opacity: 0.34; } 70% { opacity: 0.07; } 100% { transform: scale(0.55); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
form { position: relative; z-index: 1; align-self: center; justify-self: center; box-sizing: border-box; width: min(calc(100% - 32px), 440px); margin-bottom: 10vh; padding: 36px; border-radius: 16px; background: var(--card); box-shadow: var(--card-shadow); }
h1 { margin: 0 0 6px; font: 800 44px/46px 'Big Shoulders Variable', system-ui, sans-serif; letter-spacing: -0.005em; }
p { margin: 0; color: var(--text2); }
b { color: var(--text); font-weight: 600; }
.later { margin-top: 20px; }
.later p { display: none; margin-bottom: 12px; }
.js .later { display: none; }
.js.slow .later, .js.slow .later p { display: block; }
button { min-height: 40px; padding: 0 20px; border: 0; border-radius: 999px; background: var(--ink); color: var(--on-ink); font: 600 15px/20px 'Instrument Sans Variable', system-ui, sans-serif; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
@media (width < 640px) { form { padding: 28px 24px; } h1 { font-size: 38px; line-height: 40px; } }
</style>
</head>
<body>
<div class="stage" aria-hidden="true"><svg class="rings" viewBox="0 0 1400 1400"><circle class="ring" cx="700" cy="700" r="300"/><circle class="ring" cx="700" cy="700" r="420"/><circle class="ring" cx="700" cy="700" r="540"/><circle class="ring" cx="700" cy="700" r="660"/><circle class="pulse" cx="700" cy="700" r="700"/></svg></div>
<header class="top">${LOCKUP}</header>
<form id="manifest" method="post" action="${escape(page.action)}">
<input type="hidden" name="manifest" value="${escape(page.manifest)}">
<h1>Taking you to GitHub</h1>
<p>${confirm}</p>
<div class="later"><p>GitHub is taking a while.</p><button type="submit">Continue to GitHub</button></div>
</form>
</body>
</html>`;
}
