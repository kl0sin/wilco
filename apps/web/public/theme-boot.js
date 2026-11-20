// Applies the stored theme before the app starts, so a dark choice does not flash light. A file, not an inline script: the API allows scripts from 'self' only. ThemeService keeps the same key and values.
try {
  const theme = localStorage.getItem('wilco.theme');
  if (theme === 'light' || theme === 'dark')
    document.documentElement.setAttribute('data-theme', theme);
} catch {}
