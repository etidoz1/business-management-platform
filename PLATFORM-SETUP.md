# BizPilot platform setup

## Registration profile
New registrations collect the business country, online/offline/hybrid model, industry, city/state, website and customer reach. Profiles are stored in \`businessProfiles/{uid}\`. Existing accounts receive a profile from their current workspace on next sign-in; incomplete details can be updated later.

## Platform roles
Roles are stored in \`platformAccess/{uid}\` and cannot be written by normal users.

- Owner dashboard: platform-wide registration analytics and directory.
- Admin dashboard: read-only registration directory and operating metrics.
- Growth & email: public business prospect records and reviewed email campaigns.

### Provision the first owner
1. Sign in using the intended owner account and verify its email.
2. Firebase Console → Authentication → Users → copy the exact UID.
3. Firestore → create collection \`platformAccess\`.
4. Create a document whose ID is that exact UID.
5. Add \`role\` (string) = \`owner\`.
6. Sign out and back in. Owner, Admin and Growth navigation appears.

Only the owner can create/update/delete platform role documents. A normal user cannot self-promote. The initial owner must be provisioned once in Firebase Console; do not guess the UID.

### Administrator roles
Create \`platformAccess/{adminUid}\` with \`role: "admin"\` to grant access. Delete the document or change role to \`user\` to revoke access. In-app role editing is not enabled until an audited server-side role service exists.

## Email Engine deployment
See \`workers/email-engine/README.md\`. It requires Cloudflare Worker + KV, a verified Resend domain, Firebase owner UID allow-list and server-side secrets. The UI never stores email provider secrets. Website crawling is not enabled: prospects must be reviewed and saved with a public source URL and contact basis.

A public email address is not blanket permission to send marketing. Check applicable rules for each recipient country, avoid personal/private addresses and honour opt-outs. Test only with addresses you control before launching.


## Publish Firestore rules

The repository's `firestore.rules` file must be published to Firebase separately. In Firebase Console → Firestore Database → Rules, replace the current rules with the contents of this file and click Publish. Do not skip this step: without the new rules, role dashboards and profile/prospect access will not work as intended.
