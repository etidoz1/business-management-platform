# BizPilot Email Engine

The Cloudflare Worker sends reviewed business-introduction campaigns through Resend. It verifies Firebase ID tokens, restricts senders to an explicit UID allow-list, processes requests in batches of up to 20 recipients, requires an HTTPS source URL and documented contact basis, and honours global opt-outs and weekly recipient suppression in Cloudflare KV.

## Setup
1. Create a Resend account and verify the sending domain.
2. Create a Cloudflare KV namespace for opt-outs and bind it as \`OPTOUTS\` in \`wrangler.toml\`.
3. Add secrets using Wrangler; never commit secrets:
\`\`\`bash
npx wrangler secret put TAVILY_API_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put FROM_EMAIL
npx wrangler secret put OPTOUT_SECRET
npx wrangler secret put ALLOWED_SENDER_UIDS
\`\`\`
4. Set \`ALLOWED_SENDER_UIDS\` to the verified platform owner Firebase UID only.
5. Deploy from this directory: \`npx wrangler deploy\`.
6. Enter the deployed Worker URL in BizPilot → Growth & email.

The Worker cannot discover prospects until the Tavily API key and sender role are configured. It cannot send until KV, Resend domain verification, sending secrets and owner UID allow-list are configured. No email is sent just by deploying this code.

## Safeguards
- Firebase token signature, issuer and audience are verified.
- Only explicitly allowed UIDs can send.
- Resend credentials remain server-side.
- Maximum 20 recipients per request; the BizPilot dashboard automatically processes larger approved lists in sequential batches with a short pause between individual messages.
- Each approved recipient is atomically claimed in the owner's Firestore `users/{uid}/emailOutreach` collection using a one-way hash of the address and UTC ISO week. This prevents duplicate sends across concurrent campaign requests. Successful sends remain locked for that week; failed provider sends release their claim for a reviewed retry.
- Every recipient must have a valid email, HTTPS public source URL and contact basis.
- Unsubscribed email addresses are stored in KV and skipped in later campaigns.
- Every message includes an unsubscribe link and List-Unsubscribe header.
- Review marketing/privacy rules in the recipient's country. Public availability is not blanket consent. Avoid private personal addresses and purchased/harvested lists.
- Test with addresses you control before any real campaign.

The /discover endpoint uses Tavily to find relevant public business pages, checks each page's robots.txt before fetching it, and extracts only role-based business inboxes such as info@, sales@ and contact@. Results are candidates only: the owner/admin must review and save each prospect. It does not harvest personal inboxes or send automatically.
