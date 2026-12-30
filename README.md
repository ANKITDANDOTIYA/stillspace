# Stillspace

A sessions marketplace built for the Ahoum SpiritualTech Full-Stack Developer Intern assignment. Visitors can find online wellness sessions. Signed-in users can book a place, manage their profile and become creators.

Live review site: [Stillspace](https://stillspace-r895.onrender.com/)

## Run locally

Install Docker Desktop or Docker Engine with Compose v2, then run these commands from a terminal.

```sh
git clone https://github.com/ANKITDANDOTIYA/stillspace.git
cd stillspace
docker compose up --build
```

Open [localhost:8080](http://localhost:8080). The first build downloads dependencies, applies the database migrations and seeds six upcoming sessions. Email registration and login work immediately.

Use `docker compose down` to stop the app. The PostgreSQL volume persists across restarts. Compose also accepts the standalone `docker-compose up --build` command on systems with that executable.

## Sign in

Use **Sign in → Create account** to register with a name, email and password of at least eight characters. Django hashes the password. Email login uses the address as a username without mailbox verification. Google and GitHub accounts use their provider IDs and have separate booking histories.

## Enable GitHub sign-in

1. In GitHub, open [Developer settings → OAuth Apps](https://github.com/settings/developers). Choose **New OAuth App**.
2. Enter an application name such as Stillspace Local. Set the homepage to `http://localhost:8080` and the authorization callback URL to `http://localhost:8080/api/auth/github/callback/`. Register the app.
3. Copy the client ID and generate a client secret. Copy `.env.example` to `.env` in the repository root using `cp .env.example .env` or PowerShell's `Copy-Item .env.example .env`.
4. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env`. Keep that file private. Use a long random `DJANGO_SECRET_KEY` to preserve logins across container restarts.
5. Run `docker compose up --build -d` to apply the settings. Open the site using **localhost** so the callback and cookies use the same host.

## Enable Google sign-in

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), select or create a Google Cloud project. Configure branding and audience. For an external app in testing, add your Google account to the test users.
2. Under **Clients**, create a **Web application**. Add `http://localhost:8080/api/auth/google/callback/` as an authorized redirect URI, including the final slash. The server requests the `openid profile` scopes.
3. Save the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Run `docker compose up --build -d` and select **Google** on the sign-in screen.

## Environment

| Variable | Purpose |
| --- | --- |
| PUBLIC_URL | Browser origin used for OAuth, CSRF and JWT validation. Defaults to http://localhost:8080. |
| ALLOWED_HOSTS | Comma-separated Django hosts. Keep 127.0.0.1 for the container health check. |
| DJANGO_SECRET_KEY | Signing key. A blank value creates a fresh random key at backend startup. |
| POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD | Database settings shared by both services. Compose supplies local defaults. Set a private password before first startup. Changes to these settings do not reinitialize an existing volume. |
| GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | OAuth app credentials needed for login. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Google OAuth web client credentials. |
| SEED_DEMO | Defaults to true. Set false before first startup for an empty catalog. |

## Demo flow

1. Browse **Explore**, filter by category or date, and search for a title or host. The heart saves a session in this browser.
2. Select a session and choose **Sign in to book**. Use email, Google or GitHub, return to the detail page and select **Book now**. Check **My bookings** for the confirmation.
3. Open **Edit profile** to update your display name, upload a photo from your device, or use an HTTPS avatar URL. Device uploads save immediately. You can also remove your photo.
4. Select **Host a session**, then **Become a creator**. Use **New session** to publish a future date, duration, capacity, cover and description. Choose a preset cover or upload one from your device. The form uses the browser's time zone.
5. Sign in with a second account in a private browser window and book the new session. The creator's dashboard shows the attendee under the booking count. Creators can also book other hosts' sessions.
6. Edit the session or cancel it from the creator dashboard. A session with zero bookings can be deleted. A cancellation preserves booking records under **Past & cancelled**. Sessions move to history at their start time.

## Bonus features

**Image uploads and S3.** Profile photos and session covers accept JPEG, PNG or WebP up to 2 MB. The app validates and scales images to fit 512 × 512 pixels, then re-encodes them as JPEG. Local Compose uses a private SeaweedFS S3 bucket backed by the `objects` volume. Its ports stay inside the Compose network. Configure `S3_ACCESS_KEY`, `S3_SECRET_KEY` and `S3_BUCKET` before first startup. The local defaults are for development only. Hosted installations without an S3 bucket store images in PostgreSQL so uploads survive web service restarts. Uploaded covers are private until attached to a session.

**Stripe test payments.** Free sessions work without Stripe keys. For a paid test session, use a Stripe sandbox with a test secret key. Live keys are rejected.

1. Set `STRIPE_SECRET_KEY` to your `sk_test_` key in the root `.env`. For webhook delivery, sign in to the Stripe CLI and run `stripe listen --events checkout.session.completed --forward-to localhost:8080/api/payments/webhook/`. Set `STRIPE_WEBHOOK_SECRET` to the listener's signing secret. Keep the listener running.
2. Apply the settings with `docker compose up -d --build`. As a creator, publish a new session with a test price of 5 USD. The price stays fixed after publication. A price of zero creates a free session.
3. From a second account, open the session and choose **Pay & book**. Use Stripe's test card `4242 4242 4242 4242`, any future expiry and any three-digit CVC. Check **My bookings** and the creator's attendee list. Cancelling checkout does not reserve a place.
4. The backend verifies the checkout with Stripe on return or processes the signed completion webhook. Both paths use the same idempotent booking logic. If the session fills or is cancelled before fulfillment, the backend issues a test refund. No live payments are accepted.

**Rate limiting.** Nginx limits authentication and avatar uploads to 10 requests per minute per IP, and bookings and payment requests to 20 per minute per IP, with short bursts. Excess requests receive HTTP 429. To verify locally, send 20 rapid GET requests to `/api/auth/github/` without following redirects and check the response codes.

## Architecture

Nginx listens on loopback port 8080 and forwards API traffic to Django REST Framework and page requests to a separate Nginx container serving the React SPA. PostgreSQL is accessible within the Compose network. The gateway rate-limits authentication and booking requests per source IP.

Both OAuth providers use a session-bound state value. Django issues an eight-hour JWT in an HttpOnly, SameSite=Lax cookie scoped to /api/. The browser sends the CSRF token on writes. The backend resolves the current role from PostgreSQL and checks session ownership on every edit. Booking and session updates lock the same database row, and a unique constraint prevents repeat reservations.

| API | Methods | Access |
| --- | --- | --- |
| /api/auth/github/ and /api/auth/github/callback/ | GET | GitHub authorization |
| /api/auth/google/ and /api/auth/google/callback/ | GET | Google authorization |
| /api/auth/email/register/ and /api/auth/email/login/ | POST | Email registration and login |
| /api/auth/logout/ | POST | Signed in |
| /api/me/ | GET, PATCH | Current profile. Guests get 204 on GET. |
| /api/creator/ | POST | Opt into the creator role |
| /api/creator/dashboard/ | GET | Creator's sessions and attendees |
| /api/sessions/ | GET, POST | Public catalog, creator publishing |
| /api/sessions/{id}/ | GET, PATCH, DELETE | Public details, owner changes |
| /api/bookings/ | GET, POST | Own bookings, reserve with a JSON session ID |
| /api/features/ | GET | Public configuration flags for uploads, storage and checkout |
| /api/me/avatar/ | POST | Signed-in user, multipart avatar upload |
| /api/cover-images/ | POST | Creator, multipart cover upload |
| /api/images/{key}/ | GET | Published images or the owner's preview |
| /api/avatars/{key}/ | GET | Current profile image |
| /api/payments/confirm/ | POST | Verify a signed-in attendee's Stripe Checkout session |
| /api/payments/webhook/ | POST | Stripe-signed test completion events |

## Verification

```sh
docker compose ps
docker compose exec backend python manage.py test
docker compose exec backend python manage.py makemigrations --check --dry-run
```

The Django suite uses a separate PostgreSQL test database and simulated OAuth, Stripe and object storage responses. It covers email login, OAuth state, JWT, CSRF, role and ownership checks, booking history, simultaneous attempts to reserve the final seat, upload validation and payment verification. Use the demo flows above to exercise real provider connections.

## Hosted configuration

The included Render configuration builds `deploy/Dockerfile` from the repository root. It serves the React app and Django API behind Nginx on port 10000. Set the PostgreSQL connection variables, signing key and OAuth credentials in the hosting environment. Use the deployed HTTPS origin for both callback URLs. Render supplies `RENDER_EXTERNAL_URL` automatically. For hosted S3 storage, set `S3_BUCKET`, `S3_ACCESS_KEY` and `S3_SECRET_KEY` for an existing private bucket. Set `S3_ENDPOINT` for an S3-compatible provider and `S3_REGION` if needed. Without `S3_BUCKET`, images use PostgreSQL. Paid publishing appears when `STRIPE_SECRET_KEY` contains a Stripe test key. Configure `STRIPE_WEBHOOK_SECRET` and a Stripe webhook pointing to `/api/payments/webhook/` for completion delivery when a browser does not return from checkout.
