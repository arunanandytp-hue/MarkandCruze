# Mark & Cruze implementation plan

- `app/` holds the home page, public event and ticket pages, private admin pages, and route handlers. `components/` holds shared UI and client forms. `lib/` holds validation, provider integrations and queries. `supabase/schema.sql` installs the database and storage policies. `tests/` holds Vitest coverage.
- Public routes are `/`, `/events/[id]` and `/booking/[public_token]`. Admin routes are `/admin/login`, `/admin`, `/admin/events/new` and `/admin/events/[id]/edit`. The admin proxy and server actions verify the session and email allowlist.
- The events table holds scheduling, venue coordinates and address, images, price and capacity. The bookings table holds attendee data, quantity, price snapshot, payment IDs, status, ticket token and confirmation timestamp. Public event access uses RLS. Bookings and privileged RPCs are server-only. Event and image writes require an admin.
- POST `/api/razorpay/create-order` validates attendee fields and reserves capacity inside a transaction locked on the event. It calculates prices from the database. Free reservations confirm in that transaction. Paid reservations expire after 15 minutes for inventory calculations. POST `/api/razorpay/verify` verifies the checkout signature and captured payment. POST `/api/razorpay/webhook` authenticates the raw payload and reconciles captured payments. A late capture that cannot be honored requires a refund.
- Confirmed bookings use an unguessable token for the ticket URL. The verify route, webhook and free flow invoke the same Resend helper. A database claim and Resend idempotency key prevent concurrent automatic sends. Failed sends can be retried. Admin resend is an explicit second delivery.
- Environment variables are NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, NEXT_PUBLIC_RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, ADMIN_EMAILS, RESEND_API_KEY, EMAIL_FROM and NEXT_PUBLIC_SITE_URL.
- Assumptions include India Standard Time for events, whole rupees, Razorpay automatic capture, and a contact placeholder until contact details are supplied. Events with confirmed bookings are retained to preserve their tickets. The confirmed logo was copied byte-for-byte. Git metadata is in `.mark-cruze-git` because this workspace denies writes at `.git`.
- Implement and run lint, build and Vitest after each feature in the brief's order. Run the provider checklist in test mode when credentials are available.

## Change: Maps

Leaflet and React Leaflet replace Google Maps JS API and Places with OpenStreetMap tiles and explicit Nominatim searches. Leaflet renders the map and pin. React Leaflet connects them to the event form, and @types/leaflet provides TypeScript definitions. NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is no longer required.

## Change: Home page content

Update the hero headline and About copy in `app/page.tsx`. Add `components/event-categories.tsx` for the category grid and missing-image placeholders. No new dependencies.

## Change: Event details page

Add category, cover_image, gates_open, highlights, performers, facilities, facilities_note, things_to_know and terms, and raise the gallery limit to ten. Update the migration and schema header, event data and validation, admin event form and actions, public event page, homepage tiles and filters, gallery viewer, booking placeholder, Next.js image/upload configuration and Vitest coverage. Existing events may have no category. The first gallery photo is the fallback cover. No new dependencies.

## Milestone 5

Add `supabase/migrations/003_booking_rpc.sql` for locked reservations, availability and idempotent confirmation. Update the event and confirmation pages and Book Now component, and add the booking modal, shared rules, server booking and Razorpay helpers, two checkout API routes and tests. Use plain fetch with Basic auth for the two Razorpay REST calls so no npm dependency is needed. Checkout.js loads when a paid booking modal opens. A late capture requires available capacity, otherwise it needs refund handling.

## Fix: image uploads

EventForm appended every image file to one server action request. The admin proxy buffers that request, and the existing Next.js limits do not change the hosting platform's request cap. Use admin-authorized signed Supabase uploads, then save only text and validated image URLs.
