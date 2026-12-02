import { useCallback, useSyncExternalStore } from 'react';

/**
 * Site colour theme: 'dark' (default, the brand look) or 'light'. Stored per browser and applied as
 * <html data-theme>; public/theme-init.js applies it before first paint. Every component using this
 * hook re-renders together when the theme changes, including across tabs.
 */
export const THEMES = ['dark', 'light'];
const KEY = 'ownora-theme';
const EVENT = 'ownora-theme-change';

function read() {
  const t = document.documentElement.getAttribute('data-theme');
  return t === 'light' ? 'light' : 'dark';
}

function apply(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#ffffff' : '#111111');
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange) {
  const onStorage = (e) => {
    if (e.key === KEY && THEMES.includes(e.newValue)) apply(e.newValue);
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function setTheme(theme) {
  if (!THEMES.includes(theme)) return;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage blocked: the choice still applies for this visit */
  }
  apply(theme);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => 'dark');
  const toggle = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme]);
  return { theme, setTheme, toggle, isDark: theme === 'dark' };
}
