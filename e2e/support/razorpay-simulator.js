/*
 * Stand-in for https://checkout.razorpay.com/v1/checkout.js, served by Playwright route
 * interception. It exposes the same constructor/on/open API and shows a small modal with
 * "Pay successfully", "Fail payment" and "Close" buttons. Payment results come from the e2e
 * server's simulator, which signs them with HMAC-SHA256 exactly like Razorpay.
 */
(function () {
  function Razorpay(options) {
    this.options = options;
    this.handlers = {};
  }
  Razorpay.prototype.on = function (event, cb) {
    this.handlers[event] = cb;
  };
  Razorpay.prototype.open = function () {
    var self = this;
    var o = this.options;
    var root = document.createElement('div');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Razorpay test checkout');
    root.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center';
    root.innerHTML =
      '<div style="background:#fff;padding:24px;border-radius:12px;min-width:280px;font:14px sans-serif">' +
      '<p><strong>Razorpay (simulated)</strong></p>' +
      '<p data-testid="rzp-amount">Amount: ' + o.amount + ' ' + o.currency + '</p>' +
      '<p data-testid="rzp-order">' + o.order_id + '</p>' +
      '<p data-testid="rzp-method">Method: ' + ((o.prefill && o.prefill.method) || 'any') + '</p>' +
      '<button type="button" data-act="success">Pay successfully</button> ' +
      '<button type="button" data-act="failed">Fail payment</button> ' +
      '<button type="button" data-act="close">Close</button></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      var act = e.target && e.target.getAttribute('data-act');
      if (!act) return;
      if (act === 'close') {
        root.remove();
        return o.modal && o.modal.ondismiss && o.modal.ondismiss();
      }
      fetch('/api/__e2e/razorpay/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ razorpayOrderId: o.order_id, outcome: act }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          root.remove();
          window.__rzpLast = j.data;
          if (j.data.failed) return self.handlers['payment.failed'] && self.handlers['payment.failed']({ error: j.data.error });
          o.handler(j.data);
        });
    });
  };
  window.Razorpay = Razorpay;
})();
