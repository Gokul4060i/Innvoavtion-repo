/** Brand colours (same values as the website's Tailwind theme in client/src/index.css). */
export const COLORS = {
  canvas: '#f7f5f0',
  surface: '#ffffff',
  sunken: '#efece4',
  line: '#e2ddd2',
  lineStrong: '#cfc8b9',
  ink: '#1b2622',
  inkSoft: '#4a5751',
  inkMuted: '#7a857f',
  pine50: '#eef4f1',
  pine100: '#d7e6df',
  pine500: '#3d6f5d',
  pine600: '#2d5a4b',
  pine700: '#1f3d36',
  clay500: '#b9703f',
  success: '#2f7a52',
  successSoft: '#e3f1e8',
  warning: '#9a6a12',
  warningSoft: '#fbf0d9',
  danger: '#b23b32',
  dangerSoft: '#fae5e2',
  info: '#2f5f8a',
  infoSoft: '#e3edf6',
};

/** Product placeholder colours by product tone (used when a product has no photo yet). */
export const TONES = {
  sage: { cloth: '#9fbaa8', shade: '#7f9c89', bg: '#e6eee8', accent: '#5a8c78' },
  sand: { cloth: '#e3cfa5', shade: '#c9b283', bg: '#f4ede0', accent: '#b9703f' },
  slate: { cloth: '#9aa7b2', shade: '#7c8a96', bg: '#e8ecef', accent: '#2f5f8a' },
  clay: { cloth: '#d9a07a', shade: '#bd825c', bg: '#f6e8de', accent: '#985a31' },
};

export const STATUS_COLORS = {
  pending: ['warningSoft', 'warning'],
  processing: ['infoSoft', 'info'],
  packed: ['infoSoft', 'info'],
  shipped: ['pine50', 'pine600'],
  delivered: ['successSoft', 'success'],
  cancelled: ['sunken', 'inkMuted'],
  returned: ['sunken', 'inkMuted'],
  requested: ['warningSoft', 'warning'],
  approved: ['infoSoft', 'info'],
  received: ['infoSoft', 'info'],
  refunded: ['successSoft', 'success'],
  rejected: ['dangerSoft', 'danger'],
};
