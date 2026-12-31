# MirrorLink Android App (`/android`)

This is the real native Kotlin + Jetpack Compose + WebRTC Android app for **MirrorLink**.

## How to get your installable APK (automatic via GitHub)
1. Push this project to GitHub using the **GitHub** button in AI Studio.
2. Open your repository on GitHub and click the **Actions** tab to watch **Build Android APK** run (~2–3 minutes).
3. Once it finishes, open **Releases → MirrorLink Android APK (Latest)** and download **`mirrorlink.apk`** on both Android phones!

## Installing on both phones
1. Tap the downloaded `mirrorlink.apk` and approve **Install unknown apps** once.
2. If Google Play Protect shows a warning (normal for sideloaded screen-capture + Accessibility apps), tap **More details → Install anyway**.
3. On the phone you want to control remotely (Android 13–15):
   - Open **Settings → Apps → MirrorLink → ⋮ (top right) → Allow restricted settings**.
   - Back inside MirrorLink, tap **Remote Touch Control → Settings** and enable **MirrorLink** under **Accessibility**.
4. Tap **Server** inside MirrorLink anytime to point the APK to your own published `wss://<domain>/ws` signaling URL.

## Building locally in Android Studio
Open the `/android` folder directly in Android Studio (Meerkat or newer), let Gradle sync, and select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
