# Executive virtual assistant portfolio

React, Vite, Express, MongoDB Atlas, and Cloudflare R2 in one Render web service. Express serves the API under `/api` and the built frontend from the same origin. MongoDB stores content and file metadata; a private R2 bucket stores PDFs and images. The public website uses `/` and `/projects`; `/admin` requires the seeded admin account.

## Project layout

```text
backend/
  seed-files/           Local source PDFs and page-one WebP previews
  src/
    routes/             Public and admin API routes
    models.js           MongoDB content and file-metadata models
    seed.js             Idempotent content and R2 file seed
frontend/
  src/                  React pages, admin panel, and CSS
render.yaml             Single Render web service
.env.example            Local environment-variable template
```

Uploaded files are stored in a private Cloudflare R2 bucket, not on Render's ephemeral filesystem. MongoDB stores each object's key, type, size, and pending/attached state. Express streams files through `/api/files/:id` only when attached to a visible project or site setting; authenticated admins can also inspect hidden and pending files. Bucket credentials and direct object URLs are never sent to visitors. Existing GridFS objects are not migrated automatically; migrate any existing data before switching a database that already contains uploaded files. The entire `backend/seed-files/` directory, including source PDFs and page-one previews, is intentionally ignored by Git. Keep those local assets on the machine that runs the seed; the seed uploads each original PDF unchanged. The four generated WebP previews come from page 1 and are each under 150 KB.

## Local setup

1. Install Node.js 22 and npm.
2. Create a free MongoDB Atlas cluster. Create a database user and copy the Node.js connection string. For local work, add your development IP under **Network Access**. Render free services do not provide a fixed outbound IP; a broad Atlas rule (`0.0.0.0/0`) may be needed for Render, but it exposes the database endpoint to the internet. Use a unique, strong database password and a least-privilege database user. If you do not want a broad rule, use hosting with fixed egress and allowlist only those addresses. Replace the database name in the connection string and URL-encode special characters in its password.
3. Keep `backend/.env` local and untracked. Rotate the database password, R2 keys, and any auth token that was pasted into chat; do not reuse the exposed values. Add the values from `.env.example` to `backend/.env`: `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, `ADMIN_EMAIL`, a unique `ADMIN_PASSWORD` of at least 12 characters, and the four R2 settings. Generate a JWT secret with:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

   For R2, create a private bucket and an API token/key scoped to that bucket with object read, write, and delete permissions. Set `R2_ENDPOINT` to `https://<account-id>.r2.cloudflarestorage.com`, plus `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET`. Never put these credentials in frontend variables or source code. Apply the CORS settings in `r2-cors.json` to the bucket; replace `https://YOUR-SERVICE.onrender.com` with the actual Render service origin.

4. The source PDFs and previews are deliberately excluded from Git. Keep these four original files in `backend/seed-files/` on the machine that runs the seed: `inbox triage and email management.pdf`, `CALENDAR AND TRAVEL MANAGEMENT.pdf`, `RESEARCH BRIEF.pdf`, and `CLIENT ONBOARDING PACK (1).pdf`.
5. Before seeding, run the isolated round-trip dry run using a throwaway test database and a bucket whose names contain `test`. The test database must not contain project or file records. Set `SEED_TEST_MONGODB_URI`, `SEED_TEST_R2_ENDPOINT`, `SEED_TEST_R2_ACCESS_KEY_ID`, `SEED_TEST_R2_SECRET_ACCESS_KEY`, and `R2_TEST_BUCKET` in the PowerShell process using a test-only, bucket-scoped R2 key; never commit them:

   ```powershell
   $env:SEED_TEST_MONGODB_URI = "mongodb+srv://.../portfolio_test"
   $env:SEED_TEST_R2_ENDPOINT = "https://<test-account-id>.r2.cloudflarestorage.com"
   $env:SEED_TEST_R2_ACCESS_KEY_ID = "test-only-key"
   $env:SEED_TEST_R2_SECRET_ACCESS_KEY = "test-only-secret"
   $env:R2_TEST_BUCKET = "portfolio-test"
   npm run seed:dry-run
   Remove-Item Env:SEED_TEST_MONGODB_URI
   Remove-Item Env:SEED_TEST_R2_ENDPOINT
   Remove-Item Env:SEED_TEST_R2_ACCESS_KEY_ID
   Remove-Item Env:SEED_TEST_R2_SECRET_ACCESS_KEY
   Remove-Item Env:R2_TEST_BUCKET
   ```

   This validates all four PDFs and four previews, uploads them temporarily, verifies metadata and downloaded bytes, then deletes the test objects and metadata. It refuses database or bucket names without `test`. It does not create seed records. Do not point it at production resources.
6. From the project root, run:

   ```powershell
   npm install
   npm run seed
   npm run dev
   ```

7. Open `http://localhost:5173`. The development server proxies `/api` to Express on port 3000. Visit `/admin` and sign in with the configured admin email and password.

The first seed creates one admin account from the environment, the site settings, six services, and the four sample projects. It uploads their PDFs and thumbnails to R2 and records metadata in MongoDB, then marks the files attached and makes the sample cards visible. Running it again does not duplicate records or overwrite later edits. Review the privacy inventory shared separately before running the seed against a database and bucket that will serve the public site.

In development the admin cookie is HTTP-only and same-site, but not marked `Secure` so it works over localhost HTTP. On Render it is `Secure`.

If Vite reports `http proxy error: /api/content` with `ECONNREFUSED`, Express is not listening on port 3000. Check the backend terminal for missing environment variables or a failed MongoDB connection. The backend now requires MongoDB, admin/JWT settings, and all four R2 settings before it starts.

## Render deployment

1. Push the code to a Git provider. Keep `backend/.env` and `backend/seed-files/` out of Git. The root `render.yaml` is the deployment Blueprint.
2. In Render, create a **Blueprint** from the connected repository and select the repository root. It creates one Node web service.
3. In the Render service's Environment settings, set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET`. Do not put secrets in `render.yaml` or source code. Use newly rotated credentials, not the ones previously pasted into chat.
4. The build command is `npm ci && npm run build`. The start command is `npm start`. No persistent Render disk or app-server CORS configuration is needed. Apply the separate R2 bucket CORS rule in `r2-cors.json` for direct video uploads.
5. From a trusted local machine with access to the production Atlas database and R2 bucket, set the production variables in `backend/.env` and run `npm run seed` once. This uploads the local PDFs and previews to R2. Do not run this step until you have reviewed the privacy inventory and decided the files are ready to be public.
6. Confirm the Render service is healthy at `/api/health`, then test `/`, `/projects`, `/admin`, contact submission, and each “View full file” link.

Render's free service may sleep when idle. The app caches the public content response in the browser and sends cache headers; a first visit after sleep may still wait for Render to wake.

## Admin workflow

- Edit contact details, availability, headshot, video, and SEO under **Site settings**.
- Edit onboarding, communications, confidentiality, tools, offer, and about copy under **How I work**.
- Add or edit a project under **Projects**. Enter the title and three summary lines, upload a PDF (up to 10 MB) and a JPG/PNG/WebP image (up to 1 MB), then choose whether it is visible. Images are orientation-corrected, resized to at most 1600 px wide, converted to WebP without EXIF, and accompanied by a small WebP preview. SVG files are rejected. PDF page counting has a five-second timeout; a valid PDF upload is still accepted if counting fails.
- The project thumbnails made for the initial samples are page-one WebP previews. The admin panel can replace them later.
- The admin header shows the MongoDB-recorded object sizes against Cloudflare R2's [10 GB-month Standard-storage free allowance](https://developers.cloudflare.com/r2/pricing/). It also has a manual cleanup button. Pending, unreferenced uploads older than 24 hours are cleaned on server startup and daily. The cleanup job checks every project and settings reference before deleting an R2 object.
- The intro video can remain a YouTube, Vimeo, or Loom embed. Alternatively, upload MP4, WebM, or MOV up to 250 MB; the browser uploads directly to R2 using a short-lived presigned URL, then confirms the object with Express. Apply `r2-cors.json` to allow that browser upload from localhost and your Render origin.
- Public file responses support byte ranges (206), `nosniff`, a sandbox CSP, and immutable one-year caching. Hidden project files return 404 for visitors but remain available to authenticated admins.
- Add only real, approved testimonials; the public section is hidden until an approved testimonial exists.
- Contact submissions are stored in the Messages inbox. SMTP notifications are optional.

### Checklist: add a sample project

1. Review the PDF for personal, live, or confidential details before uploading; the app does not redact or alter files.
2. In `/admin`, open **Projects** and add a title plus concise Problem, What I did, and Result lines (each under 20 words, with no unsupported claims).
3. Upload the PDF and a page-one preview image (WebP, JPG, or PNG; the preview must be under 1 MB).
4. Save it hidden first, then confirm the PDF opens and its page count and size are correct.
5. Make it visible only after you approve publication, then check it on `/projects`.

## Draft project-card copy

All examples are labeled **Sample project** and **Fictional scenario**. Each statement is based on the provided PDF.

| Project | Problem | What I did | Result |
|---|---|---|---|
| Inbox triage system | An executive inbox needed clear priorities, decisions, follow-ups, and draft replies. | Grouped messages into labels, drafted replies, and prepared reusable templates and a daily digest. | Produced a categorized inbox, three response drafts, three templates, and documented next steps. |
| Calendar and travel management | Conflicting requests and a flight change affected a protected schedule across several time zones. | Applied scheduling rules, resolved meeting conflicts, and coordinated updates after a flight change. | Documented decisions, attendee messages, travel options, a contingency plan, and a consolidated itinerary. |
| Research brief | A fictional delivery fleet faced an expiring lease offer, fuel-price uncertainty, and limited pilot evidence. | Compared three electrification options, cited sources, and checked a recommendation against pilot data. | Recommended a phased 40-bike start with measurable conditions before considering the other 80. |
| Client onboarding pack | A fictional client needed clear onboarding, access controls, confidentiality terms, and repeatable routines. | Prepared a questionnaire, security checklist, confidentiality template, SOPs, 30-60-90 plan, and welcome guide. | Organized the proposed onboarding workflow, with placeholders for details still to be agreed. |

## Sample PDF privacy review

The four PDFs and their page-one previews are local-only and are not committed. The PDFs are uploaded unchanged only when you run `npm run seed`; doing so makes the sample project cards public. Review the privacy findings shared in the project conversation first, especially the live-looking form link and account details visible in screenshots. This public README intentionally does not repeat those specific links, addresses, phone numbers, or reference IDs. The app does not redact PDFs.
