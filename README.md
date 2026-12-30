# Stillspace

**A wellness session marketplace** built for the Ahoum SpiritualTech Full-Stack Developer Intern assignment.

[**Open the live demo**](https://stillspace-r895.onrender.com/) · [Source repository](https://github.com/ANKITDANDOTIYA/stillspace)

Visitors can discover upcoming online sessions. Members can book places, manage their profile and save sessions. Creators can publish sessions and review their attendees.

## Highlights

- **Explore** — Search by session or host, filter by category, date, duration and availability, and sort the results.
- **Bookings** — Reserve a place, view upcoming and past bookings, and see cancellations.
- **Creator dashboard** — Publish, edit and cancel sessions, choose a cover and review attendee counts.
- **Accounts** — Email and password, Google OAuth and GitHub OAuth. Update your display name and profile photo.
- **Images** — Upload photos and session covers from your device. Local Compose uses S3-compatible storage through SeaweedFS.
- **Optional Stripe checkout** — Paid sessions support Stripe test mode when configured. Free bookings work without Stripe.
- **Responsive interface** — Navigation, cards and forms adapt to desktop and mobile screens.

## Try the demo

1. Open [Stillspace](https://stillspace-r895.onrender.com/) and explore the catalog.
2. Open a session, sign in and select **Book now**. Find the reservation under **My bookings**.
3. Open your profile to update your name or upload a photo.
4. Select **Host a session**, become a creator and publish a session. Choose a preset cover or upload an image.
5. Use a second account in a private browser window to book the session. Return to the creator dashboard to see the attendee.

The hosted demo uses PostgreSQL for persistent images and currently offers free bookings. Stripe test checkout is available in a configured installation. Google OAuth may require a Google account added to the app's test users while the consent screen is in testing.

## Run locally

### Requirements

- Docker Desktop or Docker Engine with Compose v2
- Git

~~~sh
git clone https://github.com/ANKITDANDOTIYA/stillspace.git
cd stillspace
docker compose up --build
~~~

Open [http://localhost:8080](http://localhost:8080). The first startup applies migrations and seeds six upcoming sessions. Email registration works immediately.

~~~sh
docker compose down
~~~

The PostgreSQL and object-storage volumes persist across restarts. To start with an empty catalog, set `SEED_DEMO=false` before startup.

### Environment configuration

Copy `.env.example` to `.env` in the project root before configuring providers.

~~~sh
cp .env.example .env
~~~

On PowerShell, use `Copy-Item .env.example .env`. Keep `.env` private and set a long random `DJANGO_SECRET_KEY` and a private database password for shared deployments.

| Variables | Purpose |
| --- | --- |
| `PUBLIC_URL`, `ALLOWED_HOSTS` | Browser origin and allowed Django hosts |
| `DJANGO_SECRET_KEY` | Signing key for authentication cookies |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | PostgreSQL connection settings |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web client |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub OAuth app |
| `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Private S3-compatible storage |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional Stripe test checkout and webhook verification |

### Google and GitHub sign-in

1. Create a web client in [Google Auth Platform](https://console.cloud.google.com/auth/clients). Add `http://localhost:8080/api/auth/google/callback/` as an authorized redirect URI. Configure the audience and test users as needed. The app requests `openid profile`.
2. Create an OAuth app in [GitHub Developer settings](https://github.com/settings/developers). Set its homepage to `http://localhost:8080` and callback to `http://localhost:8080/api/auth/github/callback/`.
3. Put the respective client IDs and secrets in `.env`, then run `docker compose up -d --build`. Use **localhost** consistently in the browser.

Provider accounts and email accounts have separate booking histories. Email registration currently does not verify mailbox ownership.

### Images and payments

Images accept JPEG, PNG and WebP files up to 2 MB. The server validates and resizes them to fit 512 × 512 pixels. The local stack stores the resulting JPEGs in a private SeaweedFS S3 bucket. Without `S3_BUCKET`, hosted installations use PostgreSQL. Uploaded covers remain private until attached to a session.

For Stripe test checkout, set `STRIPE_SECRET_KEY` to an `sk_test_` key. For local webhooks, use the Stripe CLI and set `STRIPE_WEBHOOK_SECRET` to its signing secret.

~~~sh
stripe listen --events checkout.session.completed --forward-to localhost:8080/api/payments/webhook/
docker compose up -d --build
~~~

Create a new session with a test price, then book it from a second account using Stripe's test card `4242 4242 4242 4242`. The backend verifies payment before creating the booking. Checkout returns and signed webhooks share the same booking logic. Live Stripe keys are rejected.

## Architecture

| Component | Technology | Responsibility |
| --- | --- | --- |
| Frontend | React, Vite, React Router | Responsive marketplace and account screens |
| API | Django, Django REST Framework | Authentication, sessions, bookings and validation |
| Database | PostgreSQL | Accounts, bookings, sessions and optional image storage |
| Object storage | SeaweedFS / S3-compatible API | Private image storage in local Compose |
| Gateway | Nginx | Routing, upload limits and request throttling |
| Payments | Stripe Checkout | Optional test-mode payment verification |

Compose runs the frontend, backend, database, storage and gateway as separate services. The hosted Render image serves the frontend and API behind Nginx. OAuth uses session-bound state, authentication cookies are HttpOnly, and writes require CSRF protection. Booking transactions lock the session row and enforce one booking per attendee.

## API overview

| Route | Methods | Access |
| --- | --- | --- |
| `/api/sessions/` | GET, POST | Public catalog, creator publishing |
| `/api/sessions/{id}/` | GET, PATCH, DELETE | Public details, owner edits |
| `/api/bookings/` | GET, POST | Signed-in attendee |
| `/api/creator/` | POST | Opt into creator role |
| `/api/creator/dashboard/` | GET | Creator's sessions and attendees |
| `/api/me/` | GET, PATCH | Current profile |
| `/api/me/avatar/` | POST | Signed-in photo upload |
| `/api/cover-images/` | POST | Creator cover upload |
| `/api/images/{key}/` | GET | Published image or owner preview |
| `/api/auth/google/`, `/api/auth/github/` | GET | OAuth start and corresponding `callback/` routes |
| `/api/auth/email/register/`, `/api/auth/email/login/` | POST | Email authentication |
| `/api/auth/logout/` | POST | Sign out |
| `/api/payments/confirm/`, `/api/payments/webhook/` | POST | Checkout confirmation and signed webhook |

## Tests

~~~sh
docker compose ps
docker compose exec backend python manage.py test
docker compose exec backend python manage.py makemigrations --check --dry-run
~~~

The suite covers authentication, CSRF, creator ownership, booking limits and concurrency, image validation and storage, and payment verification. OAuth, Stripe and S3 responses are simulated in automated tests. The demo steps above exercise the configured providers.

## Deploy on Render

The included `render.yaml` and `deploy/Dockerfile` describe the hosted service. Configure PostgreSQL, a persistent signing key and the OAuth credentials in Render's environment settings. Register the deployed HTTPS callback URLs with both providers. Render supplies `RENDER_EXTERNAL_URL` automatically.

For hosted S3, set the bucket and credentials for an existing private bucket. Set `S3_ENDPOINT` for an S3-compatible service and `S3_REGION` when needed. Configure a Stripe test key and signed webhook endpoint to enable paid publishing. Keep all credentials in the hosting environment.
