import { createFormatters } from '@brightnest/shared';
import { config } from './config';

export { initials, slugify, titleCase } from '@brightnest/shared';

export const { formatPrice, formatNumber, formatCompact, formatDate, formatDateTime, timeAgo } = createFormatters(config);

export function cn(...classes) {
  return classes.flat().filter(Boolean).join(' ');
}
