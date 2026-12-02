import { useParams } from 'react-router-dom';
import { Printer, ArrowLeft } from 'lucide-react';
import { Button, Spinner, ErrorState } from '@/components/ui';
import { useGetMyOrderQuery, useGetOrderQuery } from '@/features/orders/ordersApi';
import { useGetPublicSettingsQuery } from '@/features/settings/settingsApi';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatDate } from '@/utils/format';
import { config } from '@/utils/config';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Splits each line into taxable value + tax from the order snapshot. The server stores the order's
 * rounded tax total; line figures here are to the paisa and the rounded total is shown separately.
 */
export function invoiceLines(o) {
  const share = o.subtotal ? Math.min(o.discount, o.subtotal) / o.subtotal : 0;
  const split = (gross, rate) => {
    if (!o.tax) return { taxable: gross, tax: 0, rate: 0 };
    const taxable = o.taxInclusive ? gross / (1 + rate / 100) : gross;
    return { taxable, tax: o.taxInclusive ? gross - taxable : (gross * rate) / 100, rate };
  };
  const items = o.items.map((i) => ({ ...i, ...split(i.lineTotal * (1 - share), i.taxRate || 0), discount: i.lineTotal * share }));
  const charges = o.shipping + (o.codFee || 0);
  return { items, charges: charges ? { ...split(charges, o.chargesTaxRate || 0), gross: charges } : null };
}

export default function InvoicePage({ staff = false }) {
  const { id } = useParams();
  useDocumentTitle('Tax invoice');
  const mine = useGetMyOrderQuery({ id }, { skip: staff });
  const admin = useGetOrderQuery({ id }, { skip: !staff });
  const q = staff ? admin : mine;
  const { data: settings } = useGetPublicSettingsQuery();
  if (q.isLoading || !settings) return <Spinner label="Loading invoice" />;
  if (q.isError) return <div className="p-6"><ErrorState error={q.error} onRetry={q.refetch} /></div>;
  const o = q.data;
  const biz = settings.business || {};
  const a = o.shippingAddress;
  const sameState = biz.state && a.state && biz.state.trim().toLowerCase() === a.state.trim().toLowerCase();
  const { items, charges } = invoiceLines(o);
  const label = o.taxLabel || 'GST';
  const cancelled = o.status === 'cancelled';

  return (
    <div className="min-h-screen bg-sunken py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-3xl items-center justify-between px-4">
        <Button variant="ghost" icon={ArrowLeft} to={staff ? `/admin/orders/${o.id}` : `/account/orders/${o.id}`}>Back to order</Button>
        <Button icon={Printer} onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <article className="theme-ivory mx-auto max-w-3xl border-t-4 border-gold p-6 text-sm text-ink shadow-[var(--shadow-pop)] sm:p-10 print:max-w-none print:p-0 print:shadow-none">
        <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:justify-between">
          <div>
            <p className="display text-2xl font-medium">{settings.storeName || config.storeName}</p>
            {biz.legalName && <p className="mt-1">{biz.legalName}</p>}
            {biz.address && <p className="text-ink-soft">{biz.address}{biz.state ? `, ${biz.state}` : ''}</p>}
            {biz.gstin && <p className="mt-1">GSTIN: <span className="font-mono">{biz.gstin}</span></p>}
            <p className="text-ink-soft">{settings.supportEmail}{settings.supportPhone ? ` · ${settings.supportPhone}` : ''}</p>
          </div>
          <div className="sm:text-right">
            <h1 className="text-sm font-semibold uppercase tracking-[0.24em] text-gold-700">{biz.gstin && o.tax ? 'Tax invoice' : 'Invoice'}</h1>
            <p>Invoice no. <span className="font-mono">{o.number}</span></p>
            <p>Date {formatDate(o.placedAt)}</p>
            {cancelled && <p className="mt-1 font-semibold text-danger-fg">CANCELLED</p>}
          </div>
        </header>

        <section className="grid grid-cols-1 gap-4 border-b border-line py-5 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-muted">Bill & ship to</p>
            <p className="mt-1 font-medium">{a.name}</p>
            <p className="text-ink-soft">{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}<br />{a.phone}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs uppercase tracking-wide text-ink-muted">Place of supply</p>
            <p className="mt-1">{a.state}</p>
            <p className="mt-2 text-xs uppercase tracking-wide text-ink-muted">Payment</p>
            <p>{o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online (Razorpay)'} · {o.paymentStatus}</p>
          </div>
        </section>

        <div className="overflow-x-auto">
          <table className="mt-5 w-full min-w-[560px] text-left">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="py-2 pr-2 font-medium">Item</th>
                <th className="py-2 pr-2 font-medium">HSN</th>
                <th className="py-2 pr-2 text-right font-medium">Qty</th>
                <th className="py-2 pr-2 text-right font-medium">Taxable value</th>
                <th className="py-2 pr-2 text-right font-medium">{label}</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((i) => (
                <tr key={i.variantId}>
                  <td className="py-2 pr-2">{i.name}<span className="block text-xs text-ink-muted">{i.variantLabel} · {i.sku} · {inr(i.price)} each{i.discount ? ` · discount ${inr(i.discount)}` : ''}</span></td>
                  <td className="py-2 pr-2 font-mono text-xs">{i.hsn || '—'}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{i.quantity}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{inr(i.taxable)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{i.rate ? `${inr(i.tax)} (${i.rate}%)` : '—'}</td>
                  <td className="py-2 text-right tabular-nums">{inr(i.taxable + i.tax)}</td>
                </tr>
              ))}
              {charges && (
                <tr>
                  <td className="py-2 pr-2">Shipping{o.codFee ? ' & cash-on-delivery fee' : ''}</td>
                  <td className="py-2 pr-2 font-mono text-xs">9968</td>
                  <td className="py-2 pr-2 text-right">1</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{inr(charges.taxable)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{charges.rate ? `${inr(charges.tax)} (${charges.rate}%)` : '—'}</td>
                  <td className="py-2 text-right tabular-nums">{inr(charges.taxable + charges.tax)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <section className="ml-auto mt-5 w-full max-w-xs space-y-1.5 border-t border-line pt-4">
          {o.tax > 0 && (sameState ? (
            <>
              <Row label={`CGST`} value={inr(o.tax / 2)} />
              <Row label={`SGST`} value={inr(o.tax / 2)} />
            </>
          ) : (
            <Row label={biz.state ? 'IGST' : label} value={inr(o.tax)} />
          ))}
          {o.tax > 0 && <p className="text-xs text-ink-muted">{o.taxInclusive ? `Prices include ${label}.` : `${label} added to prices.`} Tax total rounded to the nearest rupee.</p>}
          <Row label="Total" value={inr(o.total)} strong />
          {o.refundedAmount > 0 && <Row label="Refunded" value={`−${inr(o.refundedAmount)}`} />}
        </section>

        <footer className="mt-10 border-t border-line pt-4 text-xs text-ink-muted">
          <p>This is a computer-generated invoice and does not need a signature.{!biz.gstin && ' The seller has not added a GSTIN.'}</p>
        </footer>
      </article>
    </div>
  );
}

function Row({ label, value, strong }) {
  return (
    <div className={`flex justify-between ${strong ? 'border-t border-line pt-2 text-base font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
