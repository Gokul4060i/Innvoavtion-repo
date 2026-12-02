import { request } from '@playwright/test';
import { test, expect, newCustomer, signIn, productBySlug, setStock, stockOf, call, owner, API, WEB } from '../support/fixtures.js';

/*
 * Razorpay is simulated (see support/razorpay-simulator.js and server/scripts/e2e-server.js):
 * the browser sees a stand-in Checkout window, and payment signatures are real HMAC-SHA256
 * values made with the test key secret, so the server's verification logic runs unchanged.
 */
const harness = () => request.newContext({ baseURL: API });

async function setup(label, qty = 2, slug = 'stainless-steel-polishing-cloth') {
  const product = await productBySlug(slug); // default: ₹299, one variant
  const v = product.variants[0];
  await setStock(v.id, v.sku, 30);
  const customer = await newCustomer(label);
  await call(customer.api, 'POST', '/cart/items', { productId: product.id, variantId: v.id, quantity: qty });
  return { product, v, customer };
}

async function placeOnline(page) {
  await page.goto('/checkout');
  await expect(page.getByRole('radio', { name: /^UPI/ })).toBeChecked(); // UPI is offered first
  await page.getByRole('button', { name: /^Pay ₹/ }).click();
  const rzp = page.getByRole('dialog', { name: 'Razorpay test checkout' });
  await expect(rzp).toBeVisible();
  return rzp;
}

const orderIdFromUrl = (page) => page.url().split('/').pop();
const myOrder = (customer, id) => call(customer.api, 'GET', `/orders/mine/${id}`);

async function signedWebhook(event, paymentId) {
  const h = await harness();
  const { data } = await (await h.post('/api/__e2e/razorpay/webhook-body', { data: { event, paymentId } })).json();
  return data;
}
async function deliverWebhook(hook) {
  const h = await harness();
  return h.post('/api/v1/webhooks/razorpay', { data: hook.body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': hook.signature, 'x-razorpay-event-id': hook.eventId } });
}

test.describe('Payment options at checkout', () => {
  test('UPI, card, net banking and wallets are listed with COD; the chosen method opens first in Razorpay', async ({ page }) => {
    const { customer } = await setup('Methods');
    await signIn(page, customer);
    await page.goto('/checkout');
    for (const name of [/^UPI/, /^Credit or debit card/, /^Net banking/, /^Wallets/, /^Cash on delivery/]) await expect(page.getByRole('radio', { name })).toBeEnabled();
    await expect(page.getByRole('radio', { name: /^UPI/ })).toBeChecked();
    await page.getByRole('radio', { name: /^Credit or debit card/ }).check();
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    const rzp = page.getByRole('dialog', { name: 'Razorpay test checkout' });
    await expect(rzp.getByTestId('rzp-method')).toHaveText('Method: card');
    await rzp.getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page).toHaveURL(/order-confirmation/);
  });

  test('when online payments are off, test environments say why instead of silently showing only COD', async ({ page }) => {
    const admin = await owner();
    const current = (await call(admin, 'GET', '/settings')).payment;
    const { customer } = await setup('NoOnline');
    try {
      await call(admin, 'PUT', '/settings/payment', { onlineEnabled: false, codEnabled: true, codFee: current.codFee, codMaxOrder: current.codMaxOrder });
      await signIn(page, customer);
      await page.goto('/checkout');
      await expect(page.getByTestId('payments-setup-hint')).toContainText('switched off in Admin → Settings → Payments');
      await expect(page.getByRole('radio', { name: /^UPI/ })).toBeDisabled();
      await expect(page.getByRole('radio', { name: /^Cash on delivery/ })).toBeChecked();
    } finally {
      await call(admin, 'PUT', '/settings/payment', { onlineEnabled: true, codEnabled: true, codFee: current.codFee, codMaxOrder: current.codMaxOrder });
    }
  });
});

test.describe('Online payment (Razorpay test mode, simulated gateway)', () => {
  test('successful payment confirms the order once, even if the callback and webhooks repeat', async ({ page }) => {
    const { v, customer } = await setup('PaySuccess');
    await signIn(page, customer);
    const rzp = await placeOnline(page);
    await expect(rzp.getByTestId('rzp-amount')).toHaveText('Amount: 67700 INR'); // (2 × ₹299 + ₹79 shipping) in paise, computed by the server
    await rzp.getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page).toHaveURL(/order-confirmation/);
    await expect(page.getByRole('heading', { name: 'Thank you — order confirmed' })).toBeVisible();
    await expect(page.getByText(/Online payment · paid|· paid/)).toBeVisible();

    const id = orderIdFromUrl(page);
    let order = await myOrder(customer, id);
    expect(order.paymentStatus).toBe('paid');
    expect(order.status).toBe('processing');
    expect(await stockOf(v.sku)).toBe(28);

    // 1) the browser callback is replayed (double click, refresh, retry)
    const last = await page.evaluate(() => window.__rzpLast);
    const replay = await page.request.post('/api/v1/payments/razorpay/verify', { data: { orderId: id, ...last }, headers: { Origin: WEB } });
    expect(replay.status()).toBe(200);
    // 2) Razorpay delivers payment.captured twice with the same event id, then order.paid
    const hook = await signedWebhook('payment.captured', last.razorpay_payment_id);
    expect((await deliverWebhook(hook)).status()).toBe(200);
    expect((await deliverWebhook(hook)).status()).toBe(200);
    const orderPaid = await signedWebhook('order.paid', last.razorpay_payment_id);
    expect((await deliverWebhook(orderPaid)).status()).toBe(200);

    order = await myOrder(customer, id);
    expect(order.paymentStatus).toBe('paid');
    expect(order.timeline.filter((t) => /Payment verified/.test(t.label))).toHaveLength(1);
    expect(await stockOf(v.sku)).toBe(28); // stock taken exactly once
  });

  test('a failed payment never confirms the order; retrying from the order page works', async ({ page }) => {
    const { v, customer } = await setup('PayFail', 1);
    await signIn(page, customer);
    const rzp = await placeOnline(page);
    await rzp.getByRole('button', { name: 'Fail payment' }).click();
    await expect(page.getByText(/Payment failed/).first()).toBeVisible();
    await expect(page).toHaveURL(/order-confirmation/);
    await expect(page.getByRole('heading', { name: 'Almost there — complete your payment' })).toBeVisible();

    const id = orderIdFromUrl(page);
    let order = await myOrder(customer, id);
    expect(order.status).toBe('pending');
    expect(order.paymentStatus).not.toBe('paid');
    expect(await stockOf(v.sku)).toBe(29); // reserved while the customer can still pay


    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('dialog', { name: 'Razorpay test checkout' }).getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you — order confirmed' })).toBeVisible();
    order = await myOrder(customer, id);
    expect(order.paymentStatus).toBe('paid');
    expect(await stockOf(v.sku)).toBe(29);
  });

  test('a forged "success" (bad signature) is rejected and the order stays unpaid', async ({ page }) => {
    const { customer } = await setup('Forged', 1);
    await signIn(page, customer);
    const rzp = await placeOnline(page);
    const razorpayOrderId = await rzp.getByTestId('rzp-order').innerText();
    await rzp.getByRole('button', { name: 'Close' }).click();
    await expect(page).toHaveURL(/order-confirmation/);
    const id = orderIdFromUrl(page);
    const forged = await page.request.post('/api/v1/payments/razorpay/verify', {
      data: { orderId: id, razorpay_order_id: razorpayOrderId, razorpay_payment_id: 'pay_fake123', razorpay_signature: 'a'.repeat(64) },
      headers: { Origin: WEB },
    });
    expect(forged.status()).toBe(400);
    expect((await forged.json()).error.code).toBe('INVALID_SIGNATURE');
    // and an unsigned webhook is refused too
    const h = await harness();
    const unsigned = await h.post('/api/v1/webhooks/razorpay', { data: JSON.stringify({ event: 'payment.captured', payload: {} }), headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'bad' } });
    expect(unsigned.status()).toBe(400);
    expect((await myOrder(customer, id)).paymentStatus).not.toBe('paid');
  });

  test('customer closes the tab after paying: the webhook alone confirms the order', async ({ page }) => {
    const { customer } = await setup('TabClosed', 1);
    await signIn(page, customer);
    const rzp = await placeOnline(page);
    const razorpayOrderId = await rzp.getByTestId('rzp-order').innerText();
    await rzp.getByRole('button', { name: 'Close' }).click(); // the browser never reports success
    const id = orderIdFromUrl(page);
    expect((await myOrder(customer, id)).status).toBe('pending');

    const h = await harness();
    const paid = (await (await h.post('/api/__e2e/razorpay/pay', { data: { razorpayOrderId, outcome: 'success' } })).json()).data;
    const hook = await signedWebhook('payment.captured', paid.razorpay_payment_id);
    expect((await deliverWebhook(hook)).status()).toBe(200);

    await page.goto(`/account/orders/${id}`);
    await expect(page.getByText('Paid', { exact: true })).toBeVisible();
    expect((await myOrder(customer, id)).status).toBe('processing');
  });

  test('unpaid orders release their reserved stock when the reservation expires', async ({ page }) => {
    const { v, customer } = await setup('Expire', 3, 'bamboo-bottle-brush-set'); // own product: other tests leave unpaid orders too
    await signIn(page, customer);
    const rzp = await placeOnline(page);
    await rzp.getByRole('button', { name: 'Close' }).click();
    const id = orderIdFromUrl(page);
    expect(await stockOf(v.sku)).toBe(27);

    const h = await harness();
    await h.post('/api/__e2e/jobs/release-expired');
    const order = await myOrder(customer, id);
    expect(order.status).toBe('cancelled');
    expect(order.paymentStatus).not.toBe('paid');
    expect(await stockOf(v.sku)).toBe(30);
    await page.goto(`/account/orders/${id}`);
    await expect(page.getByText(/This order was cancelled/)).toBeVisible();
  });
});
