// The public site's small behaviour (scripts/site.mjs): the theme, the docs' rail, the tables on a phone, the pictures that rise into place.
(() => {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The theme: Auto, Light and Dark, as in the app's account menu, kept in this browser under the app's key. A change of the theme on screen grows as a circle from the button, as the app's ThemeService does (560 ms, the same curve); at once under reduced motion or without View Transitions.
  const KEY = 'wilco.theme';
  const NAMES = { system: 'Auto', light: 'Light', dark: 'Dark' };
  const button = document.querySelector('.theme');
  const label = button?.querySelector('span');
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'system';
  try {
    choice = NAMES[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : 'system';
  } catch {}
  const resolved = (c) => (c === 'system' ? (systemDark.matches ? 'dark' : 'light') : c);
  const apply = (c) => {
    if (c === 'system') delete root.dataset.theme;
    else root.dataset.theme = c;
    if (label) label.textContent = NAMES[c];
    button?.setAttribute('aria-label', `Theme: ${NAMES[c]}. Change the theme`);
  };
  apply(choice);
  button?.addEventListener('click', () => {
    const before = resolved(choice);
    choice = { system: 'light', light: 'dark', dark: 'system' }[choice];
    try {
      choice === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, choice);
    } catch {}
    if (still || !document.startViewTransition || before === resolved(choice)) return apply(choice);
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const next = choice;
    document
      .startViewTransition({ update: () => apply(next), types: ['theme'] })
      .ready.then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          {
            duration: 560,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        ),
      )
      .catch(() => {});
  });

  // The docs' rail keeps its scroll from page to page (the page puts it back as it draws), and shows the current page.
  const rail = document.querySelector('.docs .places-wrap');
  if (rail) {
    addEventListener('pagehide', () => {
      try {
        sessionStorage.setItem('wilco-rail', String(rail.scrollTop));
      } catch {}
    });
    const here = rail.querySelector('[aria-current="page"]');
    if (here && rail.scrollHeight > rail.clientHeight) {
      const top =
        here.getBoundingClientRect().top - rail.getBoundingClientRect().top + rail.scrollTop;
      if (top < rail.scrollTop || top + here.offsetHeight > rail.scrollTop + rail.clientHeight)
        rail.scrollTop = top - rail.clientHeight / 3;
    }
  }
  // On a narrow window the docs' list of pages starts folded, so the page comes first.
  const places = document.querySelector('.places-wrap');
  if (places && matchMedia('(width < 900px)').matches) {
    places.open = false;
    places.classList.add('fold');
  }

  // A table on a phone reads as label: value lines.
  for (const table of document.querySelectorAll('.article table')) {
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    for (const row of table.querySelectorAll('tbody tr'))
      [...row.children].forEach(
        (cell, i) => heads[i] && i > 0 && cell.setAttribute('data-label', heads[i]),
      );
  }

  // The hero's loops rest while it is out of sight or the tab is hidden, so they cost nothing below the fold.
  const hero = document.querySelector('.hero');
  if (hero && 'IntersectionObserver' in window) {
    let inSight = true;
    const rest = () => hero.classList.toggle('paused', !inSight || document.hidden);
    new IntersectionObserver(([entry]) => {
      inSight = entry.isIntersecting;
      rest();
    }).observe(hero);
    addEventListener('visibilitychange', rest);
  }
  // While the owner compares the hero's three idle takes (?idle=a|b|c), a chip switches between them; the page without the parameter shows none.
  const idle = new URLSearchParams(location.search).get('idle');
  if (hero && /^[abc]$/.test(idle ?? '')) {
    const chip = document.createElement('nav');
    chip.className = 'idle-chip';
    chip.setAttribute('aria-label', 'Idle takes');
    chip.innerHTML =
      'idle:' +
      ['a', 'b', 'c']
        .map((v) =>
          v === idle ? `<b aria-current="true">${v}</b>` : `<a href="?idle=${v}">${v}</a>`,
        )
        .join('·');
    document.body.append(chip);
  }

  // A big picture below the window rises into place the first time it comes into sight, once its picture is ready; one already in sight is simply there.
  if (still || !('IntersectionObserver' in window)) return;
  const seen = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        const img = [...target.querySelectorAll('img')].find((i) => i.offsetParent !== null);
        const show = () => target.classList.remove('waiting');
        if (!img || img.complete) show();
        else img.decode().then(show, show);
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  );
  for (const figure of document.querySelectorAll('.reveal')) {
    if (figure.getBoundingClientRect().top < innerHeight) continue;
    figure.classList.add('waiting');
    seen.observe(figure);
  }
})();
