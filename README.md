# MirrorLink

**MirrorLink** is a peer-to-peer Android screen-mirroring and remote-control app with a **native Kotlin + Jetpack Compose + WebRTC Android client** (`/android`), a **React + Vite web studio** (`/src`), a **Node.js/Express WebSocket signaling server** (`server.ts`), and **automated GitHub Actions APK builds** (`.github/workflows/build-apk.yml`).

> Current Android app version: **`v1.1.2` (build `4`)**  
> Minimum allowed Android build (server default): **`4` (`v1.1.2`)**  
> Default hosted signaling server: `wss://mirrorlink-3nxn.onrender.com/ws`

---

## Features

- **Two-key pairing + dual consent:** Every Host device has a permanent **Device Key** (`ML-XXX-XXX`) and a rotating, single-use **6-digit pairing code** (5-minute TTL). The Host must explicitly approve every new Viewer before streaming begins.
- **One-tap trusted reconnect:** Once approved, the server issues a cryptographic trust token (SHA-256 hashed on the Host side and verified with timing-safe comparison). Saved Viewers can reconnect later without re-entering the 6-digit code.
- **Instant revoke & session controls:**
  - **Stop** (Host app) / **Stop sharing** (persistent foreground notification) / **End** (Viewer floating dock) end the active session while keeping trusted access intact.
  - **Revoke** (Host → **Trusted Viewers**) immediately disconnects the live WebRTC stream on both devices, deletes trust, and requires a fresh 6-digit code to pair again.
  - **Delete** (Viewer → **Saved Devices**) removes a saved Host from the Viewer.
- **Live presence polling:** Saved Devices check online status automatically every 5 seconds with a manual **Refresh** action.
- **Remote touch & navigation control:** Optional `AccessibilityService` on the Host phone lets the Viewer send taps, swipes, and **Back / Home / Recents** actions.
- **Forced minimum version lock:** The signaling server can block outdated APKs immediately via environment variables and show an **Update Required** screen with a direct **Download Latest APK** button.
- **Permanent APK signing support:** Optional GitHub Secrets keep the same signing certificate across builds so future APK updates install directly over existing versions without uninstalling.
- **Direct WebRTC streaming:** Video streams directly between devices after signaling completes; the server only relays handshake and control messages.

---

## Repository Structure

```text
MirrorLink/
├── .github/workflows/build-apk.yml   # Automated APK build & GitHub Release workflow
├── android/                          # Native Kotlin + Jetpack Compose + WebRTC Android app
│   ├── app/build.gradle.kts          # Version code/name, deps, optional permanent signing
│   └── app/src/main/java/com/mirrorlink/app/
│       ├── MainActivity.kt           # Host/Viewer UI, pairing, update gate, touch forwarding
│       ├── capture/ScreenCaptureService.kt
│       ├── control/RemoteControlService.kt
│       ├── network/SignalingClient.kt
│       ├── storage/TrustStore.kt
│       └── webrtc/WebRtcEngine.kt
├── server.ts                         # Express + ws signaling server & version lock
├── src/                              # React + Vite interactive web studio
├── package.json
└── README.md
```

---

## Download & Install the Android App

1. Open your repository's **Releases** page → **MirrorLink Android APK (Latest)**.
   - Public repositories allow direct download of `mirrorlink.apk` without signing in to GitHub.
   - Artifacts under the **Actions** tab require a GitHub login.
2. Open `mirrorlink.apk` on both Android phones and allow **Install unknown apps** when prompted.
3. **Google Play Protect:** Because sideloaded APKs combining `MediaProjection` and `AccessibilityService` trigger Play Protect sideload protection, tap **More details → Install anyway** if shown. If hard-blocked, temporarily pause *Scan apps with Play Protect* in the Play Store, install `mirrorlink.apk`, and turn Play Protect right back on. *(Installing via `adb install mirrorlink.apk` over USB also bypasses browser-download blocking.)*
4. **Enable remote touch control (Host phone, optional):**
   - On Android 13–15, open **Settings → Apps → MirrorLink → ⋮ (top right) → Allow restricted settings**.
   - Inside MirrorLink, tap **Remote Touch Control → Settings** and enable **MirrorLink** under **Accessibility**.
   - Skip this step if you only want view-only screen sharing.

---

## First-Time Pairing

1. **Host phone (sharing screen):** Tap **Share This Screen → Go Online & Share Screen** and approve Android's screen capture dialog. Note your **Permanent Device Key** (`ML-XXX-XXX`) and **6-digit one-time pairing code**.
2. **Viewer phone (viewing/controlling):** Tap **Connect to Device**, type the 6 digits of the **Host Device Key** (`ML-` is prefixed automatically) and the **6-digit pairing code**, then tap **Pair & Save Device**.
3. **Approve:** Tap **Allow & Save** on the Host phone. The connection starts immediately and saves automatically for one-tap access next time.
4. **Custom server URL (optional):** Tap **Server** at the top right of the app to point to any hosted signaling server (`https://` URLs are converted automatically to `wss://.../ws`).

---

## Hosting the Signaling Server (Render — Free, No Card Required)

The signaling server (`server.ts`) acts as the lightweight switchboard for pairing and WebRTC negotiation.

1. Sign in at [render.com](https://render.com) with GitHub.
2. Create **New → Web Service** and select this repository on the **Free** plan.
3. Configure:
   - **Build Command:** `bun install --frozen-lockfile --production=false && bun run build`
   - **Start Command:** `bun run server.ts` *(or `npx tsx server.ts` on Node)*
4. Add environment variables:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | — | Set to `production` to serve built web assets |
| `MIN_ANDROID_VERSION_CODE` | No | `2` | Blocks Android APKs with a lower `versionCode` |
| `LATEST_ANDROID_VERSION_NAME` | No | `1.1.0` | Version label shown on the Update Required screen |
| `APK_DOWNLOAD_URL` | No | `""` | Direct GitHub Releases `mirrorlink.apk` link for the in-app **Download Latest APK** button |

5. Verify health at `https://<your-render-url>/api/health`:
   ```json
   {
     "ok": true,
     "signalingReady": true,
     "minAndroidVersionCode": 3,
     "latestAndroidVersionName": "1.1.1"
   }
   ```

> **Note:** Render's free tier spins down after 15 minutes of inactivity. The first request after sleep takes ~30–60 seconds to wake up.

---

## Automated APK Builds & In-Place Updates

Every push to `main` or `master` (or manual run via **Actions → Build Android APK → Run workflow**) compiles the Android app with JDK 17, Gradle 8.9, and Android SDK 35, uploads `mirrorlink-android-apk` as a workflow artifact, and updates the **`latest-apk`** GitHub Release.

> Make sure **Settings → Actions → General → Workflow permissions** is set to **Read and write permissions** so the release upload succeeds.

### Permanent Signing Key (Recommended)

Without a permanent keystore, GitHub Actions signs each APK with a temporary key, forcing users to uninstall before installing newer versions. Add these **Repository Secrets** (**Settings → Secrets and variables → Actions**) once to enable seamless in-place updates forever:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Single-line base64 string of your `.jks` keystore (including trailing `=`/`==`) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias (e.g. `mirrorlink`) |
| `ANDROID_KEY_PASSWORD` | Key password |

Generate a keystore once (without committing it to Git):

```bash
keytool -genkeypair -v -keystore /tmp/mirrorlink.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mirrorlink
base64 -w 0 /tmp/mirrorlink.jks
```

*(Never commit `.jks` files or passwords to the repository. Store a private backup copy of the keystore and password safely.)*

### Releasing a New Version & Locking Out Old Builds

1. Bump `versionCode` and `versionName` in `android/app/build.gradle.kts`.
2. Push to GitHub and wait for **Build Android APK** to finish publishing `latest-apk`.
3. Update `MIN_ANDROID_VERSION_CODE` and `LATEST_ANDROID_VERSION_NAME` in Render → **Environment** (and make sure `APK_DOWNLOAD_URL` points to your `releases/download/latest-apk/mirrorlink.apk` link).

Older APKs will immediately show **Update Required** and disconnect from signaling.

---

## Local Development

### Web app & signaling server

```bash
bun install
bun run dev       # Starts Express + Vite + WebSocket signaling on http://localhost:3000
bun run lint      # TypeScript check (tsc --noEmit)
bun run build     # Production build to dist/
```

### Android app

Open the `/android` directory in **Android Studio** (Meerkat or newer), let Gradle sync, and run on an Android 8.0+ (`minSdk = 26`, `targetSdk = 35`) device or build via **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

---

## Security Notes

- All signaling runs over TLS (`wss://`) in production (`android:usesCleartextTraffic="false"`).
- Pairing requires both the permanent **Device Key**, the rotating single-use **6-digit code**, and explicit **Host approval**.
- Trust tokens are stored as **SHA-256 hashes** on the Host and verified with `crypto.timingSafeEqual`.
- Android backups are disabled (`android:allowBackup="false"`), and `AccessibilityService` sets `canRetrieveWindowContent="false"` (gesture dispatch only; no screen text scraping).
- Make your repository **private** if you do not want others viewing the default server URL or source code. Even on a public repo, no one can access your device without your Device Key, active code, and approval.
