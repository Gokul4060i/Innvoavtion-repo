import { View } from 'react-native';
import { Text, SummaryRow, Divider } from './ui';
import { formatPrice } from '../lib/format';

/** Server-computed totals (the app never calculates prices). */
export function CartSummary({ quote }) {
  if (!quote) return null;
  return (
    <View testID="cart-summary">
      <SummaryRow label="Subtotal" value={formatPrice(quote.subtotal)} />
      {quote.discount > 0 && <SummaryRow label={`Discount${quote.couponCode ? ` (${quote.couponCode})` : ''}`} value={`−${formatPrice(quote.discount)}`} tone="success" />}
      <SummaryRow label="Shipping" value={quote.shipping ? formatPrice(quote.shipping) : 'Free'} />
      {quote.codFee > 0 && <SummaryRow label="Cash on delivery fee" value={formatPrice(quote.codFee)} />}
      {quote.tax > 0 && !quote.taxInclusive && <SummaryRow label={quote.taxLabel} value={formatPrice(quote.tax)} />}
      <Divider />
      <SummaryRow label="Total" value={formatPrice(quote.total)} strong />
      {quote.tax > 0 && quote.taxInclusive && <Text variant="muted" style={{ textAlign: 'right' }}>Includes {formatPrice(quote.tax)} {quote.taxLabel}</Text>}
    </View>
  );
}

