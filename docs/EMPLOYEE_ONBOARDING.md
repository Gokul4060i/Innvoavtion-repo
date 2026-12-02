# Employee onboarding

This page is for the owner (steps 1–3) and for new staff (the rest).

## For the owner

1. **Admin → Employees → Invite employee.** Enter their name, work email, job title and **role** (Fulfilment, Inventory, Customer Support, Store Manager, or one you created).
2. They receive **"You've been invited to the Brightnest team"** with a set-password link, valid for 72 hours. If it expires or lands in spam, use the send icon next to their name (*Resend invitation*).
3. Send them this page. On their first day, check they can see only their own modules.

When someone leaves, use **Remove access** next to their name (or set their status to Inactive) in Admin → Employees. Their sessions end immediately and their history stays in the audit log. Don't share accounts: every action is recorded under the person who did it.

---

## For new staff

### Signing in

1. Open the invite email and choose a password: at least 8 characters with a letter and a number. You're signed in straight away.
2. Next time, go to **`https://<store-domain>/staff/login`**. The store footer also has a *Staff sign-in* link.
3. **Forgot your password?** Use *Forgot password* on the sign-in page; the link works once, for 30 minutes.
4. **Change your password:** **Profile → Password**. This signs you out on other devices.
5. On a shared computer, always **Sign out** (your initials, top right). Signing out ends the session on the server.

You only see the menu items your role allows. If you need something you can't see, ask the owner; asking a colleague for their login isn't allowed.

### Fulfilment (packing and dispatch)

Works well on a phone.

1. **Orders to process** lists paid and cash-on-delivery orders that are unclaimed or already yours, oldest first.
2. Open an order and tap **Claim it**, so nobody else packs it. If you can't finish, use **Release it** to put it back in the queue.
3. **Pick:** tap each line as you take it off the shelf.
4. **Pack:** tick *items wrapped, box sealed* and *packing slip inside*, then **Mark as packed**. Use **Print packing slip** if you have a printer.
5. **Dispatch:** choose the courier, type the tracking/AWB number exactly as printed, then **Dispatch order**. The customer is emailed straight away with the tracking link.
6. Use **Internal notes** for anything the team should know. Customers never see these.

Online orders that haven't been paid yet can't be moved to packing. They appear once the payment is confirmed.

### Inventory

1. **Inventory** shows stock per SKU, with *low* and *out* filters.
2. **Adjust** a SKU:

   | Type | When | Quantity |
   |---|---|---|
   | Restock | A supplier delivery arrives | Positive |
   | Adjustment | A count differs from the system | Plus or minus |
   | Damage | Items are unsellable | Negative |
   | Return | Items came back outside the returns flow | Positive |

   Always write a reason, such as a PO number or what happened. It's kept in the stock ledger and audit log.
3. Stock can't go below zero. Orders reserve stock automatically, so never adjust stock to "make room" for an order.

### Customer support

1. **Support** lists tickets from the Contact page. Use **Assign to me** on a ticket to take it, reply (the customer gets an email), and set the status to *Pending* or *Resolved*.
2. **Returns:**
   1. *Assign to me*.
   2. **Approve** or **Reject**.
   3. When the parcel arrives, **Mark received**. Choose whether the items go back into stock.
   4. **Issue refund**. Online payments are refunded automatically through Razorpay. For cash-on-delivery orders, the refund is recorded as manual and the owner sends the bank transfer.
3. You can see a customer's order details from a return or ticket, but not the full customer list. That's by design.

### Tasks and activity

- **Tasks** shows only work assigned to you. Update the status as you go: *To do → In progress → Done*. Use *Blocked* plus a note if you're stuck.
- **Activity** is your own history: every order, stock change and return you've handled.

### Good practice

- Check that the name and address on the packing slip match the order before sealing.
- Never ask customers for card or UPI details: the store never needs them. Online payments happen in Razorpay's secure window.
- If something looks wrong (a price, a strange order, a payment alert), tell the owner rather than fixing it quietly.
