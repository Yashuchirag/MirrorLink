# MirrorLink Android App (`/android`)

Native **Kotlin + Jetpack Compose + WebRTC** Android client (`v1.1.2`, build `4`) for **MirrorLink**.

For full setup, Render hosting, version-lock environment variables, and permanent signing key instructions, see the [root README](../README.md).

## Quick Overview

- **Automatic APK builds:** Pushing to `main`/`master` runs `.github/workflows/build-apk.yml` and publishes `mirrorlink.apk` to **Releases → MirrorLink Android APK (Latest)**.
- **Default signaling server:** `wss://mirrorlink-3nxn.onrender.com/ws` (editable anytime via the **Server** button inside the app).
- **In-place updates:** Configure `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in GitHub Secrets so every future APK installs directly over the previous build.
- **Permissions:**
  - `FOREGROUND_SERVICE_MEDIA_PROJECTION` — screen capture with persistent **Stop sharing** notification.
  - `BIND_ACCESSIBILITY_SERVICE` (optional) — gesture/navigation dispatch only (`canRetrieveWindowContent="false"`). On Android 13–15, unlock via **Settings → Apps → MirrorLink → ⋮ → Allow restricted settings**.
- **Local build:** Open `/android` in Android Studio (Meerkat or newer) and run **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
