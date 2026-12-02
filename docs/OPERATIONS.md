# Operations: backups, monitoring and incidents

## Backups

There are two layers. Use both.

| Layer | What | How often | Kept | Restores to |
|---|---|---|---|---|
| **Atlas snapshots** | Whole cluster, including product photos when `STORAGE_DRIVER=gridfs` | Daily (Flex), or as configured (M10+) | Flex: last 8 days. M10+: your policy, with optional point-in-time restore | Same or new Atlas cluster |
| **Your own logical backup** (`server/scripts/backup.sh`) | The `brightnest` database, plus local uploads if `STORAGE_DRIVER=local` | Weekly, and before every risky change | As long as you keep the files | Any MongoDB, via `restore.sh` |

The second layer protects you if the Atlas account, project or region is lost or misconfigured. Store those files **outside Atlas**: another cloud bucket, or an encrypted drive.

### Running a backup

Requires MongoDB Database Tools (mongodump/mongorestore) on the machine running it.

```bash
cd server
MONGODB_URI='mongodb+srv://brightnest-backup:…@cluster/brightnest' ./scripts/backup.sh ./backups
```

This writes `backups/brightnest-<UTC time>/` containing:
- `db.archive.gz`;
- `uploads.tar.gz`, only for local uploads;
- `SHA256SUMS`.

The URI is passed to mongodump in a temporary config file, so the password doesn't appear in the process list. Encrypt the folder before uploading it anywhere, for example `age` or `gpg -c`.

### Restoring

Always restore into a **new database first**:

```bash
MONGODB_URI='mongodb+srv://admin-user:…@cluster/brightnest_restore' ./scripts/restore.sh backups/brightnest-2026-10-29T08-11-28Z --drop
```

1. The script checks the checksums.
2. It asks you to type the target database name.
3. It restores every collection and its indexes into the new database.

Then:
1. Point a staging API at `brightnest_restore` and run the smoke test.
2. **Switch production:** either set `MONGODB_URI` to the restored database and redeploy, or run the restore again into `brightnest` during a maintenance window.
3. **Afterwards:** check the latest orders in Admin → Orders. Anything placed after the backup time is not in the restore.
   - Razorpay is the source of truth for payments after that point. Reconcile via Dashboard → Transactions; the webhook will not re-send old events.

**Tested:** a backup and restore drill was run during the Phase 3 checks. 345 documents across 24 collections were restored, every collection count and index matched the original, and the API started and signed in against the restored copy. See [TEST_REPORT.md](TEST_REPORT.md).

**Recovery targets** (realistic for this setup):
- **Data loss (RPO):** up to 24 hours on Flex. Minutes with M10 point-in-time restore.
- **Time to restore (RTO):** about 30–60 minutes for a database of this size.

### Restoring from an Atlas snapshot

Atlas → *Backup* → cluster → *Snapshots* → **Restore** → choose a target cluster (ideally a new one) → update `MONGODB_URI` → redeploy → smoke test.

### Drill

Once a quarter, restore the latest snapshot or backup into a scratch database and run the smoke test against it. Note the date in the table below.

| Date | Source | Result | By |
|---|---|---|---|
| 2026-10-29 | `backup.sh` → `restore.sh` (staging rehearsal) | All 24 collections and indexes matched; API served the restored data | Phase 3 checks |

---

## Monitoring and alerts

| What | Tool | Set up |
|---|---|---|
| **Is the site up?** | UptimeRobot, Better Stack, or Render's built-in health check | Monitor `https://brightnest.in/` (storefront) and `https://<api>/health/ready` (API + database) every 1–5 minutes. Alert by email/SMS/WhatsApp. `/health/ready` returns 503 when MongoDB is unreachable. |
| **Things a person must look at** | `ALERT_WEBHOOK_URL` (Slack, Discord or Google Chat incoming webhook) | The API posts an alert for: payment amount mismatches, Razorpay webhook processing failures, failed refunds, server errors (500s), failed background jobs, crashes. Each alert type is sent at most once per 10 minutes. Everything is also logged at `error` level. |
| **Database health** | Atlas Alerts | Atlas → *Project → Alerts*. Enable: connections above 80% of limit, disk/storage above 80%, replication lag, and (M10+) query targeting and CPU. Add your email/phone. |
| **Payments** | Razorpay Dashboard | *Webhooks* shows failed deliveries. Razorpay retries automatically; the API is idempotent, so retries are safe. |
| **Logs** | Render *Logs* (or your host) | JSON logs (pino): every request with method, path, status, time and request ID. Query strings, cookies, passwords, tokens and signatures are never logged. For longer retention, add a log drain (Better Stack, Datadog, Papertrail) in Render settings. |
| **Build version** | `GET /health` | Returns the deployed commit (`version`) so you can confirm what is live. |

### Background jobs

These run on the instance where `JOBS_ENABLED=true`:
- **Every minute:** release stock reserved by unpaid online orders after `PAYMENT_RESERVATION_MINUTES`. It checks Razorpay first, so a late payment isn't cancelled.
- **Every 15 minutes:** ask Razorpay about refunds still pending after an hour, and settle them. This covers missed `refund.processed` webhooks.

---

## Incident runbook

| Symptom | Check | Fix |
|---|---|---|
| Site down (storefront) | Vercel status, the domain's DNS | Roll back the deployment in Vercel; check DNS records |
| "Can't reach the server" in the store | `https://<api>/health/ready` | 503 → database: check Atlas status, network access list and the user password. No response → Render: check logs and restart; roll back the deploy. |
| Customers can't sign in after a busy hour | Audit log IPs; the API logs show 429s | `TRUST_PROXY` is wrong, so everyone shares one rate-limit bucket. Fix it ([DEPLOYMENT.md](DEPLOYMENT.md#trust_proxy)). |
| Paid on Razorpay but order shows "awaiting payment" | Razorpay → payment → webhook deliveries; API logs for `webhook-failed` | Make sure the webhook URL and secret match. Use **Resend** in Razorpay. Unpaid reservations are only cancelled after the job checks Razorpay. |
| "Payment amount does not match" alert | Razorpay payment vs. order total | Don't ship. Refund in Razorpay, contact the customer, investigate. This means something tampered with the amount or there's a bug. |
| Refund failed alert | Order page → payment section | Use **Retry refund** on the order. If it keeps failing, check the Razorpay balance/settlements. |
| Emails not arriving | `node scripts/check-env.js` (SMTP check); provider dashboard | Check credentials, SPF/DKIM, and the provider's sending limits |
| Suspected account compromise (staff) | Audit log for that person | Admin → Employees → set to **inactive** (ends all their sessions immediately). Rotate any shared credentials. |
| Suspected leak of `JWT_SECRET` | — | Set a new `JWT_SECRET` and redeploy. Everyone is signed out and old tokens stop working. |
| Need to stop selling quickly | — | Admin → Settings → Payments: turn off both methods (checkout refuses new orders), or set products to Draft. Use the announcement bar to tell customers. |

---

## Capacity

Measured during the Phase 3 checks on a 2-vCPU container running both the API and MongoDB, with 50,000 orders, 5,000 customers and 120 products (details in [TEST_REPORT.md](TEST_REPORT.md)):

- Catalogue pages: about 900–1,600 requests per second (served from a 15-second in-memory cache).
- Mixed checkouts: about 28 orders per second with 40 shoppers checking out continuously.
- A 200-shopper rush on one item with 50 in stock: exactly 50 orders and 0 oversold, all done in 12 seconds.

A small brand's real peak is far below these. Upgrade the Render plan or Atlas tier if `/health/ready` slows down or Atlas alerts on CPU or connections.

With more than one API instance:
- set `JOBS_ENABLED=true` on only one;
- rate limits and the short catalogue cache are per instance (acceptable);
- image storage must be `gridfs` or a shared disk.
