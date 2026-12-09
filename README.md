# Executive virtual assistant portfolio

React, Vite, Express, MongoDB Atlas, and private Cloudflare R2 storage in one Render web service. Express serves the public site and `/api` from the same origin. There is no required seed command: sign in at `/admin` to configure the site and upload its content.

## Project layout

```text
backend/
  src/
    routes/             Public and admin API routes
    models.js           MongoDB content and file metadata
frontend/
  src/                  Public pages and the admin panel
render.yaml             Single Render web service
.env.example            Local environment-variable template
```

MongoDB stores site content and file metadata. The private R2 bucket stores PDFs, images, and optional intro videos, so uploads survive Render deploys. The app streams approved files through `/api/files/:id`; bucket credentials and direct object URLs are not exposed to visitors.

## Local setup

1. Install Node.js 22.
2. Create a MongoDB Atlas cluster and database user. Allow your development IP under **Network Access**. Use a unique database password and URL-encode special characters in the connection string.
3. Keep `backend/.env` local and untracked. Copy the required settings from `.env.example`: `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, `ADMIN_EMAIL`, an `ADMIN_PASSWORD` of at least 12 characters, and the four R2 settings. For R2, create a private bucket and a bucket-scoped key with object read, write, and delete permissions. Apply `r2-cors.json` to the bucket for direct video uploads.
4. From the project root, run:

   ```powershell
   npm ci
   npm run dev
   ```

5. Open `http://localhost:5173/admin` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. On the first server start, the app creates the one admin account automatically if it does not already exist. The password is hashed in MongoDB. After signing in, use the admin sections below to configure the site and upload content.

The public page reports that setup is incomplete until you save **Site settings** in the admin panel. You do not need to run a database seed.

If Vite reports `http proxy error: /api/content` with `ECONNREFUSED`, Express is not listening on port 3000. Check the backend terminal for missing environment variables or a failed MongoDB/R2 startup check.

## Render deployment

1. Create a Render Blueprint from the repository root. `render.yaml` configures one Node web service.
2. Set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` in the Render service's Environment settings. Keep secrets out of Git and rotate any credentials previously shared in chat.
3. Render runs `npm ci && npm run build` and `npm start`. No persistent Render disk or API CORS configuration is needed. Apply `r2-cors.json` to R2 for browser-to-bucket video uploads, replacing the placeholder with your Render origin.
4. After the service is live, visit `/admin`, sign in, and enter your site content. The first save of **Site settings** creates the settings record. Add services and projects in their sections. The public page becomes available once the required site settings are saved.
5. Atlas must allow connections from your Render service's outbound IP ranges. For local development, allow your local public IP separately. Avoid `0.0.0.0/0` where possible.

Render's free service may sleep when idle. Browser caching and stale responses help the public page remain responsive while Render wakes.

## Admin sections

- **Site settings:** name, positioning, email, links, availability, SEO, headshot image, and intro video. Choose a YouTube, Vimeo, or Loom embed link, or upload MP4, WebM, or MOV up to 250 MB directly to R2.
- **Services:** add, edit, reorder, and delete service titles and one-line outcomes.
- **How I work:** edit onboarding, communication, confidentiality, tools, starter offer, and about copy. Review all draft text and replace bracketed placeholders before publishing.
- **Projects:** add, edit, reorder, hide, or delete project cards. Each card has a title, slug, Problem / What I did / Result lines, a PDF upload (up to 10 MB), and a thumbnail image (JPG, PNG, or WebP up to 1 MB). A visible card requires both files. The PDF is kept unchanged; images are converted to WebP, resized, and stripped of EXIF.
- **Testimonials:** add only real, approved testimonials. The public section remains hidden until one is approved.
- **Messages:** review contact-form submissions.

Uploads use explicit sections: profile image and intro video are under **Site settings**; project PDFs and thumbnail images are under **Projects**. Files are stored privately in R2 and served through the app. Pending, unreferenced uploads older than 24 hours are cleaned at startup, daily, or with the admin cleanup button. The storage meter shows MongoDB-recorded object sizes against R2's 10 GB-month Standard free allowance.

### Adding a project

1. Review the PDF for personal, live, or confidential details before uploading. The app does not redact or edit PDFs.
2. In `/admin`, open **Projects** and enter a title, concise summary lines, and a card slug.
3. Choose the project PDF and thumbnail image.
4. Save the project hidden first. Confirm the PDF opens and the page count and file size look right.
5. Make the card visible only after you approve publication, then check it on `/projects`.
