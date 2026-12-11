# BizPilot — Business Management Platform

BizPilot is an early-stage business workspace for small and growing businesses. The current MVP includes a responsive dashboard for products and services, orders, customers, expenses, owner details and basic reports.

## Current features

- Responsive dashboard and mobile navigation.
- Product/service catalogue with add, search and delete.
- Order recording and status updates.
- Customer records derived from recorded orders.
- Expense recording and deletion.
- Revenue/expense summary, CSV export and JSON backup export.
- Light/dark appearance toggle.
- Firebase Authentication with email/password sign-in and registration.
- Email verification required before workspace access, with resend and verification-check actions.
- Firestore cloud workspace stored separately for each authenticated user at `users/{uid}/workspace/main`.
- Browser-local persistence for responsive use and local fallback.

## Firebase setup

The web app uses Firebase Authentication and Cloud Firestore. Email/Password sign-in must be enabled in Firebase Authentication. The deployed site domain must be listed under Authentication → Settings → Authorized domains. The Firestore rules in `firestore.rules` allow each signed-in user to read and write only their own workspace document and deny all other access by default.

The current data model is per-user. Shared businesses, staff invitations, team roles and cross-user collaboration are not implemented. Existing browser-local records are not automatically migrated to Firestore; a new cloud workspace starts with an empty state unless data is entered after sign-in.

## Important limitations

This remains an early-stage MVP, not a production-ready SaaS platform. It does not yet include staff roles, business membership, server-side business workflows, automated receipts, payment processing, verified payment webhooks, a live storefront, comprehensive audit history, or production monitoring. The dashboard chart includes illustrative bars; financial totals are calculated from records entered by the user. Reports are operational summaries, not tax or audited financial statements.

Do not enter confidential or real customer financial information until the product has completed a full security, privacy and operational review.

## Run and deploy

Use the GitHub Pages deployment or serve the project from a local web server. Opening `index.html` directly as a `file://` URL is not a supported Firebase sign-in origin. Any local test server domain must be added to Firebase Authentication → Settings → Authorized domains.

No frontend build step or package installation is required; Firebase SDK modules are loaded from Google's CDN.

## Files

- `index.html` — application structure and authentication screens.
- `styles.css` — responsive interface, theme and authentication presentation.
- `app.js` — Firebase initialization, authentication state, workspace sync, navigation, forms, calculations and exports.
- `firestore.rules` — per-user Firestore access control.
- `.nojekyll` — disables Jekyll processing for GitHub Pages.

## Roadmap

1. Validate the product with a focused group of small businesses.
2. Add shared business workspaces, staff invitations and granular roles.
3. Add robust inventory movements and order line items.
4. Integrate payments through a supported payment provider, with verified webhooks.
5. Add audit history, cloud backups and data export/deletion controls.
6. Add notifications, invoices, receipts and richer reporting.
7. Complete automated testing, security review and production monitoring.

## Development status

**Firebase-backed MVP deployed for review.** Authentication, email verification and per-user Firestore storage are implemented. Shared team access and production SaaS hardening remain future milestones.


## Global registration, platform dashboards and Growth Engine

The global profile extension collects country, online/offline/hybrid model, industry, location, website and customer reach during sign-up, and provides a Business Profile editor. Platform dashboards are role-gated by Firestore `platformAccess/{uid}` records. The Owner dashboard manages admin access; the Admin dashboard provides read-only business registration oversight. The Growth & Email workspace saves prospects, uses the Cloudflare Worker/Tavily discovery endpoint to find public role-based business inboxes, and sends reviewed campaigns through Resend with opt-out handling. See `PLATFORM-SETUP.md` and `workers/email-engine/README.md` for required manual provisioning and secrets.

**Not activated by code commits alone:** Firebase Firestore rules must be published, the first owner UID must be provisioned, and the Cloudflare Worker/KV/Resend/Tavily credentials must be configured. No campaign is sent until the owner explicitly approves it.

## Custom email verification handler

The repository includes `verify-email.html`, a Firebase Auth action-code handler. It accepts Firebase's `mode=verifyEmail` and `oobCode` query parameters, calls Firebase Auth `applyActionCode`, reports expired/invalid/used codes distinctly, and removes the one-time code from the visible URL after successful verification.

To activate the custom handler after this change is merged and GitHub Pages has deployed it:

1. Confirm `https://etidoz1.github.io/business-management-platform/verify-email.html` loads.
2. In Firebase Console → Authentication → Templates → Email address verification, open the template's action URL/customise settings.
3. Set the custom action URL/handler to `https://etidoz1.github.io/business-management-platform/verify-email.html` and save. Keep Firebase's generated action link placeholder (for example `%LINK%`) intact in the email template; do not paste a one-time verification URL into the template.
4. Send a fresh verification email from BizPilot and test the newest message only.

The custom handler must be deployed and configured in the Firebase email template before it is used. Existing verification links keep their original handler and should not be reused. This handler does not bypass Firebase verification or change account roles.
