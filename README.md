# Mark & Cruze

Event discovery, online slot booking, Razorpay checkout & webhook reconciliation, QR ticket issuance, and admin event/check-in operations built with Next.js 16, React 19, Tailwind CSS v4, Supabase, Leaflet, and Resend.

## Routes

- `/` — Public event slideshow, category showcase, and upcoming event search/filtering with live availability
- `/events/[id]` — Event detail page with gallery, highlights, performers, facilities, Leaflet venue map, and booking modal
- `/booking/[public_token]` — Confirmed booking summary and per-slot signed QR tickets
- `/admin/login` — Allowlisted admin authentication
- `/admin` — Admin dashboard (search, upcoming/past filtering, event management, bookings links)
- `/admin/events/new`, `/admin/events/[id]/edit` — Event editor with direct-to-Supabase signed image uploads and Nominatim venue picker
- `/admin/events/[id]/bookings` — Attendee bookings list, CSV export (`/export`), venue QR ticket check-in, email resend, and Razorpay refund actions
- `/api/razorpay/create-order` — Rate-limited slot reservation and Razorpay order creation (free events confirm immediately)
- `/api/razorpay/verify` — Client checkout verification, payment capture check, confirmation email, and late-capture refund handling
- `/api/razorpay/webhook` — Signed Razorpay webhook reconciliation (`payment.captured`, `refund.processed`, `refund.created`)
- `/api/health` — Runtime configuration readiness check

## Setup

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Copy `.env.example` to `.env.local` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_EMAILS` (comma-separated allowlist)
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `RESEND_API_KEY`, `EMAIL_FROM`, `NEXT_PUBLIC_SITE_URL`
3. Apply SQL scripts in Supabase SQL Editor in order:
   1. `supabase/schema.sql`
   2. `supabase/migrations/002_event_details.sql`
   3. `supabase/migrations/003_booking_rpc.sql`
   4. `supabase/migrations/004_production_readiness.sql`
   5. `supabase/migrations/005_per_slot_checkin.sql`
4. Configure Razorpay Webhook URL to `https://<your-domain>/api/razorpay/webhook` for `payment.captured` and `refund.processed` events.

## Verification

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```
