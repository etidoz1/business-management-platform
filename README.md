# BizPilot — Business Management Platform

BizPilot is an early-stage business workspace prototype for small and growing businesses. The first release focuses on product catalogues, order tracking, customer records, expense logging and a basic business summary.

## Current prototype

- Responsive dashboard and mobile navigation.
- Product/service catalogue with add, search and delete.
- Order recording and status updates.
- Customer list derived from recorded orders.
- Expense recording and deletion.
- Revenue/expense summary and CSV export.
- JSON backup export.
- Light/dark appearance toggle.
- Browser-local persistence using localStorage.
- Empty states and basic input validation.

## Important limitations

This is a frontend prototype, not a production SaaS application. Data is stored only in the current browser and device. There is no user authentication, cloud database, multi-user access, server-side validation, live storefront, payment processing, automated receipts, staff roles, or cloud backup. Do not enter confidential or real customer financial information.

The dashboard chart currently uses illustrative bars; financial totals are calculated from records entered by the user. Reports are operational summaries, not tax or audited financial statements.

## Run locally

Open `index.html` in a modern browser. No build step or package installation is required.

## Files

- `index.html` — application structure.
- `styles.css` — responsive interface and theme.
- `app.js` — local demo data, navigation, forms, calculations and exports.

## Roadmap

1. Validate the product with a focused group of small businesses.
2. Add secure authentication and server-side data storage.
3. Add business profiles and public shareable storefronts.
4. Add robust inventory movements and order line items.
5. Integrate payments through a supported payment provider, with verified webhooks.
6. Add staff roles, permissions, audit history and cloud backups.
7. Add notifications, invoices, receipts and richer reporting.
8. Add automated tests, security review and production monitoring.

## Security and privacy

Production authentication, access control, server-side validation, rate limiting, payment webhook verification, data export/deletion controls and privacy documentation must be implemented before handling real customer data or payments.

## Development status

**Frontend MVP prototype deployed for review.** Production backend and payment integrations remain future milestones.
