# Praisewall — collect and show customer testimonials

Customers open a branded link, write a testimonial and tick consent. The owner approves the best ones and shows them on any website with a two-line embed, or links to a public wall page. Priced in rupees: Free, Pro ₹249/month, Business ₹699/month.

## Stack (Cloudflare only)
- **Workers** – API, collection form (`/c/:link`), wall page (`/w/:link`), public JSON (`/api/public/wall/:link`)
- **Workers Static Assets** – landing page, dashboard, `embed.js`
- **D1** – database `praisewall` (schema in `migrations/`)
- **Cron Trigger** – daily cleanup of expired sessions and rate-limit rows
- Spam protection: per-IP rate limit, hidden honeypot field, optional **Turnstile**

## Embed
```html
<div data-praisewall="your-link"></div>
<script src="https://YOUR-DEPLOYMENT/embed.js" async></script>
```

## Deploy (Cloudflare Workers Builds)
1. Workers & Pages → Create → Import a repository → this repo, project name `praisewall`.
2. Build command `npm install`, deploy command `npx wrangler deploy`.
3. The D1 id is in `wrangler.jsonc` and the schema is applied. For a fresh database: `npx wrangler d1 migrations apply praisewall --remote`.

## Settings (Worker → Settings → Variables and secrets)
| Name | Type | Needed for |
|---|---|---|
| `ADMIN_EMAILS` | text | Emails that see the Admin page |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | secret | Paid plans (`rzp_test_` keys first) |
| `RAZORPAY_WEBHOOK_SECRET` | secret | Webhook at `/api/billing/webhook` |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | text / secret | Bot check on sign-up and collection form |

## Tests
```
npm install && npx wrangler d1 migrations apply praisewall --local && npx wrangler dev
node test/smoke.mjs http://localhost:8787
```
45 checks: auth, sessions, access control, cross-site blocking, wall CRUD, public collection with consent and honeypot, approval flow, public wall and JSON (emails never exposed), embed, plan limits, billing guards, account deletion.

## Free-tier fit
Static files are free and unlimited. Each wall view is one Worker request and one D1 read of up to 200 rows; the free tier (100,000 requests and 5 million rows read a day) covers thousands of daily wall views. Past that, Workers Paid is $5/month.

## Email
Set the `RESEND_API_KEY` secret to switch on emails (sent from alerts@c2cv.com, replies to support.c2cv@gmail.com; `ALERT_FROM` optional).
