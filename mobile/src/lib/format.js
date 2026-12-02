import { createFormatters, assetUrl as sharedAssetUrl } from '@brightnest/shared';
import { config } from './config';

export const { formatPrice, formatDate, formatDateTime, timeAgo } = createFormatters(config);

/** Product photos are served by the API as /uploads/...; the app needs absolute URLs. */
export const assetUrl = (path) => sharedAssetUrl(path, config.apiBaseUrl);
