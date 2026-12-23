# Jones Portfolio Android app

This is a standalone native Android application built with Kotlin and Jetpack Compose. Its public portfolio follows the website's mobile section order, compact four-column tools grid, and three-bar dropdown navigation. It uses the existing Render API and private Cloudflare R2 storage; it does not embed or package the website.

## Open and run in Android Studio

1. Open this `android` folder as a project in Android Studio.
2. Allow Gradle sync to finish. The project uses Android Gradle Plugin 8.7.3, Kotlin 2.0.21, Compose, and Android SDK 35.
3. Select an emulator or connected Android device and press **Run**.

The app calls `https://executive-va-portfolio.onrender.com` by default. Change `API_BASE_URL` in `app/build.gradle.kts` if the deployed API address changes. Android's system picker is used for project PDFs, images, and introduction videos; the admin password is kept in app memory only.

The public portfolio is cached on-device for offline viewing. Published project PDFs open in the app's native page-by-page reader rather than a browser. Admin edits, contact form messages, media uploads, and storage maintenance use the same backend endpoints and data as the web app.
