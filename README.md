# Executive virtual assistant portfolio

React, Vite, Express, MongoDB Atlas, and private Cloudflare R2 storage. The frontend is built and deployed to GitHub Pages by GitHub Actions whenever a commit is pushed to `main`; the API runs on Render. The public portfolio is also the visual editor: click **Admin** at the bottom of the page, enter the admin password, then click visible content to edit it in place.

## Project layout

```text
backend/
  src/
    routes/             Public and admin API routes
    models.js           MongoDB content and file metadata
frontend/
  src/                  Portfolio pages and visual editing mode
render.yaml             Single Render web service
gh-pages/               Local Vite build output for GitHub Pages
.env.example            Local environment-variable template
```

MongoDB stores site content and file metadata. The private R2 bucket stores PDFs, images, and optional intro videos, so uploads survive Render deploys. The app streams approved files through `/api/files/:id`; bucket credentials and direct object URLs are never exposed to visitors.

Published project PDFs open in an in-site viewer on the web, with a download option. In the Android app, they open in a native page-by-page reader instead of launching a browser.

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

1. Create a Render Blueprint from the repository root. `render.yaml` configures the Node API service.
2. Set `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` in the Render service's Environment settings. Keep secrets out of Git and rotate any credentials previously shared in chat.
3. Render runs `npm ci` and `npm start`; GitHub Pages builds and serves the frontend separately. The Render Blueprint sets `FRONTEND_ORIGINS` to the GitHub Pages origin. If you already have a Render service, sync the Blueprint or set that environment variable manually, then redeploy. Apply `r2-cors.json` to R2 for browser-to-bucket video uploads; it includes the GitHub Pages origin and local development origins.
4. Open `/admin` on the GitHub Pages site and enter the admin password once. It remains available for edits and uploads until sign-out or page refresh. No seed command is required. If the database is empty, the service creates editable placeholders during startup.
5. Atlas must allow connections from your Render service's outbound IP ranges. Local development also requires your local public IP. Avoid `0.0.0.0/0` where possible.

Render's free service may sleep when idle. Browser caching and stale responses help the public page remain responsive while Render wakes. The stack workflow triggers a Render deploy hook for backend changes and waits for the pushed commit to become healthy before publishing an Android update.

## Staged Supabase migration

The Supabase API is an alternative backend; GitHub Pages remains the website host, and Cloudflare R2 remains the storage for large videos and APKs. Keep Render running during the migration. The initial schema (`supabase/migrations/20261230130000_initial_schema.sql`) was applied manually; apply `supabase/migrations/20261230160500_api_rate_limits.sql` once in the Supabase SQL Editor before deploying the Edge Function. The API's login and contact endpoints need that migration.

Before importing data, add these values to the local, untracked `backend/.env`: `MONGODB_URI`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `SUPABASE_URL`. Also add `SUPABASE_SECRET_KEY` from Supabase **Project Settings → API Keys → Secret keys**. This key is only for the local import script; never put it in frontend variables, Android builds, GitHub, or source control. On older projects, `SUPABASE_SERVICE_ROLE_KEY` is accepted as a fallback. From the repository root, run a dry run and inspect the counts:

```powershell
npm run migrate:supabase --workspace backend
```

Only after reviewing the counts and confirming the SQL migration is applied, import the data:

```powershell
npm run migrate:supabase --workspace backend -- --apply
```

The import leaves MongoDB and R2 unchanged. Small PDFs/images are copied to the private Supabase bucket; large files, videos, and APKs continue using R2.

In Supabase **Project Settings → Edge Functions → Secrets**, configure `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` for the function. To keep contact email alerts, also configure `RESEND_API_KEY`, `CONTACT_FROM`, and `CONTACT_TO`; without them, submissions are stored in Supabase but do not send an email alert.

In Supabase, create a personal access token at **Account → Access Tokens**. In the GitHub repository, open **Settings → Secrets and variables → Actions → Secrets** and add it as `SUPABASE_ACCESS_TOKEN`. Do not share that token. In the **Variables** tab, add:

- `SUPABASE_API_DEPLOY_ENABLED` = `true`
- `SUPABASE_PUBLISHABLE_KEY` = the project's publishable key

Do not add `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` to GitHub variables. Supabase supplies the function's server key at runtime; the GitHub token above only lets Actions deploy the function.

Keep `PORTFOLIO_API_BASE_URL` unset (or on Render) while deploying and smoke-testing the Supabase function; that prevents the public site and Android builds from switching early. Push the function changes to `main` to deploy it through GitHub Actions. The workflow continues deploying Render during this stage. Test `https://daezzckilpluusbyjzbc.supabase.co/functions/v1/api/health` and `https://daezzckilpluusbyjzbc.supabase.co/functions/v1/api/content`, then verify admin edits, file uploads, and Android update checks. After the import and those checks succeed, set `PORTFOLIO_API_BASE_URL` to `https://daezzckilpluusbyjzbc.supabase.co/functions/v1` and push to `main` to rebuild GitHub Pages and the Android app. The publishable key is public; do not use the service-role key in this variable.

If Supabase is unavailable before making edits there, restore `PORTFOLIO_API_BASE_URL` to `https://executive-va-portfolio.onrender.com` (or remove it) and redeploy the site. Edits made after cutover are not automatically copied back to MongoDB, so keep Render available and arrange a reverse data sync before rolling back after accepting Supabase-side changes.

## Android app updates

The Render API stores published APKs in the configured private R2 bucket and exposes the latest release through `/api/app-version`. Each release APK is served from `/api/app-updates/:versionCode`; the API streams it from R2, so Render's temporary filesystem is not used. APK uploads are limited to 100 MB and must be valid APK ZIP archives containing an Android manifest and DEX file.

### One-time workflow setup

The `.github/workflows/deploy-stack.yml` workflow runs on pushes to `main`. It tests the backend and builds the website; backend changes trigger a Render deploy-hook request and the workflow waits until Render reports that exact commit healthy. Android app source/build changes trigger a Gradle debug build and publish the APK only after validation. The separate `deploy-pages.yml` continues to publish the website at the same GitHub Pages URL.

Add these values as **repository Actions secrets** under **Settings → Secrets and variables → Actions**. Do not put secret values in Git or chat:

- `RENDER_DEPLOY_HOOK_URL`: the deploy hook URL for the Render API service.
- `PORTFOLIO_ADMIN_PASSWORD`: the admin password used by the API to authorize publishing.
- `ANDROID_DEBUG_KEYSTORE_BASE64`: Base64-encoded contents of the same `%USERPROFILE%\.android\debug.keystore` that signed the Android app currently installed on devices. GitHub's fresh runner otherwise creates a different debug signing key, and Android will reject updates signed with it.

Create the Render deploy hook in the service's **Settings → Deploy Hook** section. To prepare the keystore secret locally in PowerShell, encode the file and enter the resulting value directly into GitHub's secret form; never paste it into source control or chat:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\.android\debug.keystore"))
```

Keep the Android application ID unchanged. For each Android app release, increment `versionCode` and update `versionName` in `android/app/build.gradle.kts` following the project's versioning convention, then commit and push. CI rejects an Android app change without a higher code, or a code not higher than the latest server release. Release notes are taken from the commit message, and updates are non-forced by default. Android Studio can still be used locally for development and error checking; CI builds the pushed source independently and publishes `app-debug.apk` to the server.

If the currently installed app was signed with a release key rather than the Android Studio debug key, configure CI with that matching signing setup instead. If the signing key changes, install the first build signed with the new key manually; subsequent updates can be delivered through the app.

The server stores published APKs in the configured private R2 bucket and exposes the latest release through `/api/app-version`. Each release APK is served from `/api/app-updates/:versionCode`; Render's temporary filesystem is not used. APK uploads are limited to 100 MB and must be valid APK ZIP archives containing an Android manifest and DEX file. The app checks for updates on launch and refresh, then lets the user download and open the Android package installer. Android still requires the user to confirm installation; apps cannot silently install themselves.

The deploy workflow also publishes `app-debug.apk` as an asset on the latest GitHub Android release. The website footer links directly to `https://github.com/booom-gang/jones-portfolio/releases/latest/download/app-debug.apk`.

The Render Blueprint sets `PUBLIC_API_URL` to the current service URL. Update it if the API's public domain changes.

## GitHub Pages frontend with Render API

The frontend builds into the repository-root `gh-pages/` folder, using the project-site base path `/jones-portfolio/`. It calls the Render API directly; set `VITE_API_BASE_URL` at build time only if the API URL differs from `https://executive-va-portfolio.onrender.com`. The generated `404.html` preserves the `/admin` and `/projects` routes on GitHub Pages.

The `.github/workflows/deploy-pages.yml` workflow builds the site and deploys it to GitHub Pages on every push to `main`. GitHub Pages remains the hosting service that preserves the current site URL; GitHub Actions is already the deployment method. In repository **Settings → Pages**, ensure **Build and deployment → Source** is set to **GitHub Actions**.

GitHub Pages serves the site at `https://booom-gang.github.io/jones-portfolio/`. A local commit will not deploy until it is pushed to `main`; after the push, follow the workflow run under **Actions** to watch the build and deployment.

The Render Blueprint sets `FRONTEND_ORIGINS` to `https://booom-gang.github.io` (origin only, without the repository path). For an existing Render service, sync the Blueprint or set this environment variable manually and redeploy. Add the same origin to `r2-cors.json` and apply that configuration to the private R2 bucket for direct video uploads. GitHub Pages cannot configure custom response security headers; review this limitation if you depend on them.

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
