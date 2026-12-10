# Executive virtual assistant portfolio

React, Vite, Express, MongoDB Atlas, and private Cloudflare R2 storage in one Render web service. The public portfolio is also the visual editor: click **Admin** at the bottom of the page, enter the admin password, then click visible content to edit it in place.

## Project layout

```text
backend/
  src/
    routes/             Public and admin API routes
    models.js           MongoDB content and file metadata
frontend/
  src/                  Portfolio pages and visual editing mode
render.yaml             Single Render web service
.env.example            Local environment-variable template
```

MongoDB stores site content and file metadata. The private R2 bucket stores PDFs, images, and optional intro videos, so uploads survive Render deploys. The app streams approved files through `/api/files/:id`; bucket credentials and direct object URLs are never exposed to visitors.

## Local setup

1. Install Node.js 22.
2. Create a MongoDB Atlas cluster and database user. If you want to run the app locally, allow your development network's public IP under **Network Access**. Use a unique database password and URL-encode special characters in the connection string.
3. Keep `backend/.env` local and untracked. Copy the required settings from `.env.example`: `MONGODB_URI`, `ADMIN_EMAIL`, an `ADMIN_PASSWORD` of at least 12 characters, and the four R2 settings. Enter the admin password once after opening `/admin`; it stays in page memory until sign-out or refresh and is sent automatically with protected requests. For R2, create a private bucket and a bucket-scoped key with object read, write, and delete permissions. Apply `r2-cors.json` to the bucket for direct video uploads.
4. From the project root, run:

   ```powershell
   npm ci
   npm run dev
   ```

5. Open `http://localhost:5173`. On the first server start with an empty database, the app creates editable placeholder settings, services, and four hidden project cards automatically. It also creates the single admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` if one does not exist. Click **Admin** at the bottom of the page and enter the admin password.

If Vite reports `http proxy error: /api/content` with `ECONNREFUSED`, Express is not listening on port 3000. Check the API terminal for a MongoDB or R2 connection error.

## Render deployment

1. Create a Render Blueprint from the repository root. `render.yaml` configures one Node web service.
2. Set `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` in the Render service's Environment settings. Keep secrets out of Git and rotate any credentials previously shared in chat.
3. Render runs `npm ci && npm run build` and `npm start`. No persistent Render disk or API CORS configuration is needed. Apply `r2-cors.json` to R2 for browser-to-bucket video uploads, replacing the placeholder with your Render origin.
4. Open `/admin` on the deployed site and enter the admin password once. It remains available for edits and uploads until sign-out or page refresh. No seed command is required. If the database is empty, the service creates editable placeholders during startup.
5. Atlas must allow connections from your Render service's outbound IP ranges. Local development also requires your local public IP. Avoid `0.0.0.0/0` where possible.

Render's free service may sleep when idle. Browser caching and stale responses help the public page remain responsive while Render wakes.

## Vercel frontend with Render API

The Vercel setup serves the Vite frontend and rewrites `/api/*` requests to the existing Render service. Import the `frontend` Vite application as a standalone project and set its root directory to `frontend`; this lets Vercel read `frontend/vercel.json`. Connect it to `booom-gang/jones-portfolio`, not another repository. The rewrite currently targets `https://executive-va-portfolio.onrender.com`; update `frontend/vercel.json` if the Render service URL changes.

Set `FRONTEND_ORIGINS` on Render to the exact public Vercel origin, for example `https://your-project.vercel.app` (no path or trailing slash). Separate additional trusted production/custom origins with commas. Do not allow arbitrary origins. Add the same exact Vercel origin to `r2-cors.json` and apply the CORS settings to the private R2 bucket so direct video uploads work. Vercel's `allowScripts` install message is a warning; look further down the deployment log for the actual build result.

## Visual editing

- Open `/admin` (or click **Admin** at the bottom of the public site) and enter the admin password. The admin page shows the live site for in-place editing; no browser session or cookie is used. Each save, upload, reorder, or delete asks for the password again. The navigation highlights the section currently in view.
- Click text to open a focused editor, then confirm with the admin password to save. **Done editing** hides the hints; **Sign out** leaves admin mode on this page.
- Click the headshot area to upload a JPG, PNG, or WebP profile image up to 25 MB. Use **Upload/Replace intro video** below the player to upload MP4, WebM, or MOV up to 250 MB, or use **Edit video link instead** for a YouTube, Vimeo, or Loom URL.
- Click any service title or outcome to edit it. Use the card controls to reorder or delete services, or **Add a service** to add another.
- Click project text to edit it. Use **Add a project** for a new card. Upload the project PDF (up to 10 MB) and thumbnail (JPG, PNG, or WebP up to 25 MB) using the card's media controls. Projects stay hidden until both files are uploaded and you choose **Publish project**. Use the card controls to reorder, unpublish, or delete projects.
- Edit, hide, or delete testimonials in place. Add only genuine client quotes you have permission to publish; new testimonials start hidden.
- The **Call me** buttons use the configured phone number. The **Let's talk** section shows that number as a direct `tel:` link below its introduction, alongside direct `wa.me` and `mailto:` links. Enter phone and WhatsApp numbers in international format from the visual editor.
- Edit onboarding, communication, confidentiality, tools, starter offer, contact details, and about copy by clicking the content itself. Click **SEO** in the editor navigation to change the page title and search description.

Images are converted to WebP, resized, and stripped of EXIF. Uploaded PDFs are kept unchanged. Review PDFs for personal, live, or confidential details before uploading; the app does not redact files. Pending unreferenced uploads older than 24 hours are cleaned at startup and daily. Public files are streamed from the private bucket through Express.
