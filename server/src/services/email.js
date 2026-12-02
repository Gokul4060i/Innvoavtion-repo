/**
 * Transactional email. Configure SMTP_* env vars for any provider (Amazon SES, Postmark, Brevo,
 * Gmail SMTP…). Without SMTP_HOST, emails are not sent: in development they are logged, and in
 * tests they are captured in `outbox` so assertions can read them.
 */
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { keepAlive } from '../utils/background.js';

export const outbox = [];

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const url = (path) => `${env.PUBLIC_ORIGIN}${path}`;
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

function layout(title, paragraphs, cta) {
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f7f5f0;padding:24px;color:#1b2622">
<div style="max-width:520px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="line-height:1.55;margin:0 0 12px">${esc(p)}</p>`).join('')}
${cta ? `<p style="margin:24px 0"><a href="${esc(cta.href)}" style="background:#1f3d36;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(cta.label)}</a></p>` : ''}
<p style="color:#7a857f;font-size:12px;margin-top:24px">Brightnest · reusable home care</p></div></body></html>`;
  const text = [title, '', ...paragraphs, cta ? `\n${cta.label}: ${cta.href}` : ''].join('\n');
  return { html, text };
}

export const templates = {
  passwordReset: ({ name, token }) => ({
    subject: 'Reset your Brightnest password',
    ...layout(`Hi ${name},`, ['We received a request to reset your password. This link works once and expires in 30 minutes.', "If you didn't ask for this, you can ignore this email."], { label: 'Choose a new password', href: url(`/reset-password?token=${encodeURIComponent(token)}`) }),
  }),
  staffInvite: ({ name, token }) => ({
    subject: "You've been invited to the Brightnest team",
    ...layout(`Welcome, ${name}`, ['An administrator created a staff account for you. Set your password to sign in. The link expires in 72 hours.'], { label: 'Set your password', href: url(`/reset-password?token=${encodeURIComponent(token)}&invite=1`) }),
  }),
  orderPlaced: ({ order }) => ({
    subject: `Order ${order.number} received`,
    ...layout(`Thanks, ${order.customerName}`, [`We've received order ${order.number} for ${rupees(order.total)}.`, order.paymentMethod === 'cod' ? 'Please keep cash ready on delivery.' : 'We will confirm as soon as your payment is verified.'], { label: 'View your order', href: url(`/account/orders/${order._id}`) }),
  }),
  orderPaid: ({ order }) => ({
    subject: `Payment received for ${order.number}`,
    ...layout('Payment confirmed', [`We received ${rupees(order.total)} for order ${order.number}. We'll pack it shortly.`], { label: 'Track order', href: url(`/account/orders/${order._id}`) }),
  }),
  orderShipped: ({ order }) => ({
    subject: `${order.number} is on its way`,
    ...layout('Your order has shipped', [`${order.courier} tracking number: ${order.trackingNumber}.`], { label: order.trackingUrl ? 'Track with courier' : 'View your order', href: order.trackingUrl || url(`/account/orders/${order._id}`) }),
  }),
  orderDelivered: ({ order }) => ({ subject: `${order.number} was delivered`, ...layout('Delivered', ['We hope you love it. You can leave a review from your account.'], { label: 'Write a review', href: url('/account/reviews') }) }),
  orderCancelled: ({ order, refund }) => ({
    subject: `${order.number} was cancelled`,
    ...layout('Order cancelled', [`Order ${order.number} has been cancelled.`, refund ? `A refund of ${rupees(refund)} has been started to your original payment method (5–7 working days).` : '']),
  }),
  returnUpdate: ({ ret }) => ({ subject: `Return ${ret.number}: ${ret.status}`, ...layout('Return update', [`Your return ${ret.number} is now ${ret.status}.`, ret.status === 'refunded' ? `Refund amount: ${rupees(ret.refundAmount)}.` : '']) }),
  ticketReply: ({ ticket, text }) => ({ subject: `Re: ${ticket.subject} [${ticket.number}]`, ...layout(`Hi ${ticket.name},`, [text]) }),
};

/** Fire-and-forget (kept alive on Vercel): email failures are logged, never surfaced to the API caller. */
export function sendEmail(to, template, data) {
  const t = templates[template](data);
  const message = { from: env.EMAIL_FROM, to, subject: t.subject, text: t.text, html: t.html };
  if (env.isTest) {
    outbox.push({ to, template, subject: t.subject, text: t.text, data });
    return Promise.resolve();
  }
  return keepAlive(transport
    .sendMail(message)
    .then(() => {
      if (env.SMTP_HOST) return;
      // Development convenience: print the body so reset/invite links can be followed. In production the body
      // (which can contain one-time tokens) is never logged — only a warning that email isn't configured.
      if (env.isProd) logger.warn({ to, template }, 'email not sent — SMTP is not configured');
      else logger.info({ to, subject: t.subject, text: t.text }, 'email (not sent — SMTP not configured)');
    })
    .catch((err) => logger.error({ err, to, template }, 'email send failed')));
}
