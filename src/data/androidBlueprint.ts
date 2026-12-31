import {
  AndroidPermissionItem,
  ArchitectureStage,
  CodeBlueprintFile,
  ProductionEssential,
  SideloadStep,
} from '../types/mirror';

export const HERO_IMAGE_PATH = '/src/assets/images/android_studio_hero_1798696367472.jpg';
export const DARK_HERO_IMAGE_PATH = '/src/assets/images/hero_phone_duo_dark_1798698159049.jpg';
export const CONTROL_DETAIL_IMAGE_PATH = '/src/assets/images/control_glass_detail_1798698158290.jpg';
export const SCREEN_WALLPAPER_PATH = '/src/assets/images/android_screen_preview_1798696366438.jpg';
export const BLUEPRINT_TEXTURE_PATH = '/src/assets/images/android_blueprint_texture_1798696365831.jpg';

export const ANDROID_PERMISSIONS: AndroidPermissionItem[] = [
  {
    id: 'media-projection',
    name: 'Screen Capture Consent',
    manifestKey: 'MediaProjectionManager',
    category: 'capture',
    apiLevel: 'API 21+ (Android 5.0)',
    required: true,
    summary: 'Core system API that captures frames from the device display into a VirtualDisplay surface.',
    whyNeeded: 'Android never allows apps to read another app’s pixels silently. Calling createScreenCaptureIntent() triggers the OS consent dialog and returns a single-session token.',
    userPrompt: 'System dialog lets the user share a single app or the entire screen (Android 14+).',
    storeNote: 'Allowed when clearly triggered by user action. Never cache or bypass the consent token; Android 14+ invalidates tokens after one projection session.',
  },
  {
    id: 'fgs-media-projection',
    name: 'Foreground Media Projection Service',
    manifestKey: 'FOREGROUND_SERVICE_MEDIA_PROJECTION',
    category: 'service',
    apiLevel: 'API 34+ (Android 14)',
    required: true,
    summary: 'Keeps real-time screen capture alive even when the user switches to another app.',
    whyNeeded: 'On Android 14 and newer, calling getMediaProjection() crashes with a SecurityException unless a foreground service of type mediaProjection is already active.',
    userPrompt: 'Displays a persistent status-bar notification with a Stop Sharing button at all times.',
    storeNote: 'You must declare foregroundServiceType="mediaProjection" in AndroidManifest.xml and submit a short demo video in Play Console.',
  },
  {
    id: 'foreground-service',
    name: 'Foreground Service Permission',
    manifestKey: 'FOREGROUND_SERVICE',
    category: 'service',
    apiLevel: 'API 28+ (Android 9)',
    required: true,
    summary: 'Base permission granting the app the right to run visible background tasks.',
    whyNeeded: 'Prevents the OS Doze mode or memory killer from tearing down the WebRTC PeerConnection when the host leaves your app.',
    userPrompt: 'Normal permission granted at install time; paired with a visible ongoing notification.',
    storeNote: 'Keep the service lifecycle strictly bounded to the active sharing session and release VirtualDisplay on stop.',
  },
  {
    id: 'post-notifications',
    name: 'Live Session Notifications',
    manifestKey: 'POST_NOTIFICATIONS',
    category: 'service',
    apiLevel: 'API 33+ (Android 13)',
    required: true,
    summary: 'Ensures the ongoing "Screen is being shared" notification and pairing request alerts remain visible.',
    whyNeeded: 'Android 13+ suppresses notifications without runtime approval. Users need an immediate one-tap Stop button from the notification shade.',
    userPrompt: 'Runtime prompt shown right before generating a pairing code for the first time.',
    storeNote: 'Provide a clear rationale explaining that the notification lets them monitor and end active remote sessions.',
  },
  {
    id: 'internet',
    name: 'Network & Connectivity',
    manifestKey: 'INTERNET · ACCESS_NETWORK_STATE',
    category: 'network',
    apiLevel: 'API 1+',
    required: true,
    summary: 'Enables WebSocket pairing code exchange and peer-to-peer WebRTC media transport.',
    whyNeeded: 'Both devices exchange SDP offers and ICE candidates over TLS WebSockets (wss://), then monitor Wi-Fi vs cellular handoffs via ConnectivityManager.',
    userPrompt: 'Normal install-time permissions — no runtime popup shown to the user.',
    storeNote: 'Enforce HTTPS/WSS in network_security_config.xml and disallow cleartext HTTP traffic in release builds.',
  },
  {
    id: 'wake-lock',
    name: 'CPU & Network Wake Lock',
    manifestKey: 'WAKE_LOCK',
    category: 'network',
    apiLevel: 'API 1+',
    required: false,
    summary: 'Prevents the CPU from sleeping mid-stream while the host screen is actively mirroring.',
    whyNeeded: 'Useful for longer support sessions where video encoding pauses unpredictably on aggressive vendor battery managers.',
    userPrompt: 'Normal install-time permission; optionally prompt to exempt from battery optimization.',
    storeNote: 'Release the wake lock immediately inside onDestroy() or when the viewer disconnects.',
  },
  {
    id: 'overlay',
    name: 'Floating Stop Indicator',
    manifestKey: 'SYSTEM_ALERT_WINDOW',
    category: 'optional',
    apiLevel: 'API 23+ (Android 6.0)',
    required: false,
    summary: 'Shows a compact draggable floating pill over other apps with Pause and Disconnect actions.',
    whyNeeded: 'Gives the person holding the shared device instant visibility and a panic-stop button without pulling down the notification shade.',
    userPrompt: 'Redirects user to the "Display over other apps" system settings screen.',
    storeNote: 'Only request if the user enables the floating widget option; keep the app fully functional without it.',
  },
  {
    id: 'accessibility',
    name: 'Remote Touch Input (Optional)',
    manifestKey: 'BIND_ACCESSIBILITY_SERVICE',
    category: 'optional',
    apiLevel: 'API 24+ (Android 7.0)',
    required: false,
    summary: 'Needed only if you later upgrade from view-only mirroring to remote tap and swipe control.',
    whyNeeded: 'MediaProjection only captures pixels. Injecting taps via dispatchGesture() requires a user-enabled AccessibilityService.',
    userPrompt: 'Manual multi-step opt-in inside Android Accessibility Settings with clear warning.',
    storeNote: 'Strictly audited by Google Play. Ship v1 as view-only first; add remote control only after reviewing the Accessibility policy.',
  },
];

export const ARCHITECTURE_STAGES: ArchitectureStage[] = [
  {
    id: 'code-gen',
    step: '01',
    title: '6-Digit Code Generation',
    shortLabel: 'Pair Code',
    layer: 'Signaling Server · Crypto',
    summary: 'The host device opens a TLS WebSocket and requests a session. The server generates a cryptographically random 6-digit code bound to a 5-minute TTL.',
    androidApis: ['OkHttp WebSocketClient', 'crypto.randomInt (server)', 'StateFlow<PairingState>'],
    securityNote: 'Never generate codes client-side without server collision checks. Rate-limit viewer guesses (max 5–8 per minute per IP/socket).',
    latencyBudget: '< 120 ms',
  },
  {
    id: 'lookup',
    step: '02',
    title: 'Code Entry & Handshake',
    shortLabel: 'Lookup',
    layer: 'Viewer Device · Signaling',
    summary: 'The second device submits the 6-digit code and a friendly device label. The server verifies the room is unexpired and currently unpaired.',
    androidApis: ['Jetpack Compose OTP Field', 'WSS JSON Frame', 'Room Rate Limiter'],
    securityNote: 'Codes become unusable after pairing completes or once TTL expires so old screenshots cannot reopen access.',
    latencyBudget: '< 150 ms',
  },
  {
    id: 'consent',
    step: '03',
    title: 'Dual-Consent Approval',
    shortLabel: 'Consent',
    layer: 'Host Device · Android OS',
    summary: 'Before a single pixel leaves the phone, the host approves the incoming viewer prompt AND grants the Android MediaProjection capture dialog.',
    androidApis: ['MediaProjectionManager', 'ActivityResultContracts', 'Foreground Service Notice'],
    securityNote: 'Android 14+ lets the host choose "Share one app" instead of the entire screen, protecting banking and messaging apps.',
    latencyBudget: 'User action',
  },
  {
    id: 'ice',
    step: '04',
    title: 'NAT Traversal (STUN / TURN)',
    shortLabel: 'ICE / NAT',
    layer: 'WebRTC PeerConnection',
    summary: 'Both peers exchange SDP descriptions and ICE candidates through the signaling server. STUN finds direct routes; TURN relays across strict carrier NATs.',
    androidApis: ['PeerConnectionFactory', 'IceServer (STUN + TURN)', 'Trickle ICE'],
    securityNote: 'Always issue short-lived TURN credentials (HMAC time-limited username/password) instead of embedding static relay secrets in the APK.',
    latencyBudget: '200 – 900 ms',
  },
  {
    id: 'encode',
    step: '05',
    title: 'Hardware Screen Encoding',
    shortLabel: 'Encode',
    layer: 'Host Device · GPU Pipeline',
    summary: 'VirtualDisplay feeds screen frames directly into a SurfaceTextureEnumerator and Android MediaCodec H.264/VP8 encoder at adaptive bitrate.',
    androidApis: ['ScreenCapturerAndroid', 'HardwareVideoEncoderFactory', 'VirtualDisplay'],
    securityNote: 'Secure windows flagged with FLAG_SECURE (banking apps, password managers) automatically render black at the OS level.',
    latencyBudget: '16 – 35 ms',
  },
  {
    id: 'render',
    step: '06',
    title: 'Encrypted Live Viewing',
    shortLabel: 'Render',
    layer: 'Viewer Device · Display',
    summary: 'Encoded video travels encrypted end-to-end via DTLS-SRTP directly to the viewer’s hardware SurfaceViewRenderer with optional DataChannel tap events.',
    androidApis: ['SurfaceViewRenderer', 'EglBase', 'RTCDataChannel (optional)'],
    securityNote: 'Show a persistent red/vermilion stop banner on the host device so either side can terminate the stream in under 1 second.',
    latencyBudget: '40 – 120 ms',
  },
];

export const CODE_BLUEPRINTS: CodeBlueprintFile[] = [
  {
    id: 'manifest',
    label: 'AndroidManifest.xml',
    language: 'xml',
    description: 'Minimum permissions and Android 14+ mediaProjection foreground service declaration.',
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">

  <!-- Core networking for WSS signaling & WebRTC media -->
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

  <!-- Keeps capture alive while user leaves your app (Android 14+ required) -->
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />

  <!-- Required on Android 13+ so the active-share Stop button is visible -->
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

  <application
      android:usesCleartextTraffic="false"
      android:networkSecurityConfig="@xml/network_security_config">

    <service
        android:name=".capture.ScreenCaptureService"
        android:exported="false"
        android:foregroundServiceType="mediaProjection" />

    <!-- Optional: enables remote tap, swipe, and Back/Home/Recents -->
    <service
        android:name=".control.RemoteControlService"
        android:exported="false"
        android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
      <intent-filter>
        <action android:name="android.accessibilityservice.AccessibilityService" />
      </intent-filter>
      <meta-data
          android:name="android.accessibilityservice"
          android:resource="@xml/accessibility_config" />
    </service>

  </application>
</manifest>`,
  },
  {
    id: 'service',
    label: 'ScreenCaptureService.kt',
    language: 'kotlin',
    description: 'Foreground service wrapper that starts notification BEFORE calling getMediaProjection().',
    code: `package com.mirrorlink.capture

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import org.webrtc.*

class ScreenCaptureService : Service() {

    private var screenCapturer: ScreenCapturerAndroid? = null
    private var videoSource: VideoSource? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopCaptureAndSelf()
            return START_NOT_STICKY
        }

        // Android 14+: startForeground() MUST happen before MediaProjection
        val notification = buildOngoingNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent?.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent?.getParcelableExtra(EXTRA_RESULT_DATA)
        }

        if (resultData == null) {
            stopSelf()
            return START_NOT_STICKY
        }

        screenCapturer = ScreenCapturerAndroid(resultData, object : MediaProjection.Callback() {
            override fun onStop() {
                stopCaptureAndSelf()
            }
        })

        // Wire screenCapturer to EglBase + SurfaceTextureHelper + VideoSource
        screenCapturer?.startCapture(720, 1600, 30)
        return START_NOT_STICKY
    }

    private fun stopCaptureAndSelf() {
        screenCapturer?.stopCapture()
        screenCapturer?.dispose()
        screenCapturer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun buildOngoingNotification(): Notification {
        val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this, 0, stopIntent, PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("Screen sharing is active")
            .setContentText("Connected viewer can see your display.")
            .setOngoing(true)
            .addAction(0, "Stop sharing", stopPending)
            .build()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val CHANNEL_ID = "mirrorlink_capture"
        const val NOTIFICATION_ID = 4102
        const val ACTION_STOP = "com.mirrorlink.STOP"
        const val EXTRA_RESULT_DATA = "extra_result_data"
    }
}`,
  },
  {
    id: 'signaling',
    label: 'SignalingClient.kt',
    language: 'kotlin',
    description: 'OkHttp WebSocket client exchanging the 6-digit pairing code and WebRTC SDP/ICE messages.',
    code: `package com.mirrorlink.network

import okhttp3.*
import org.json.JSONObject

class SignalingClient(
    private val serverWssUrl: String,
    private val onEvent: (JSONObject) -> Unit
) {
    private val client = OkHttpClient()
    private var socket: WebSocket? = null

    fun connect() {
        val request = Request.Builder().url(serverWssUrl).build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val json = JSONObject(text)
                onEvent(json)
            }
        })
    }

    fun requestPairingCode(deviceName: String) {
        send(JSONObject().put("type", "host:create").put("deviceName", deviceName))
    }

    fun joinWithCode(sixDigitCode: String, deviceName: String) {
        send(
            JSONObject()
                .put("type", "viewer:join")
                .put("code", sixDigitCode)
                .put("deviceName", deviceName)
        )
    }

    fun respondToRequest(approve: Boolean) {
        send(JSONObject().put("type", if (approve) "host:approve" else "host:reject"))
    }

    fun relayIceCandidate(candidate: JSONObject) {
        send(JSONObject().put("type", "webrtc:ice").put("payload", candidate))
    }

    private fun send(payload: JSONObject) {
        socket?.send(payload.toString())
    }

    fun close() {
        send(JSONObject().put("type", "session:end"))
        socket?.close(1000, "Session ended")
    }
}`,
  },
  {
    id: 'gradle',
    label: 'build.gradle.kts',
    language: 'kotlin',
    description: 'Recommended dependencies for a modern Jetpack Compose + WebRTC Android app.',
    code: `dependencies {
    // UI — Jetpack Compose + Material 3
    implementation(platform("androidx.compose:compose-bom:2025.02.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.10.0")

    // Real-time WebRTC media engine (maintained community fork)
    implementation("io.getstream:stream-webrtc-android:1.3.8")

    // WebSocket signaling client (TLS / WSS)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Coroutines & lifecycle state management
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
}`,
  },
  {
    id: 'remote-control',
    label: 'RemoteControlService.kt',
    language: 'kotlin',
    description: 'AccessibilityService that injects remote taps, swipes, and Back/Home/Recents on the host phone.',
    code: `package com.mirrorlink.control

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.view.accessibility.AccessibilityEvent

class RemoteControlService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    override fun onDestroy() {
        super.onDestroy()
        instance = null
    }

    // Coordinates are normalized (0.0f..1.0f) from the viewer video frame
    fun dispatchTap(normX: Float, normY: Float) {
        val dm = resources.displayMetrics
        val x = (normX.coerceIn(0f, 1f)) * dm.widthPixels
        val y = (normY.coerceIn(0f, 1f)) * dm.heightPixels
        val path = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(path, 0, 50)
        dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    fun dispatchSwipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long = 260) {
        val dm = resources.displayMetrics
        val path = Path().apply {
            moveTo(x1.coerceIn(0f, 1f) * dm.widthPixels, y1.coerceIn(0f, 1f) * dm.heightPixels)
            lineTo(x2.coerceIn(0f, 1f) * dm.widthPixels, y2.coerceIn(0f, 1f) * dm.heightPixels)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0, durationMs)
        dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    fun performNav(action: String) {
        when (action) {
            "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
        }
    }

    companion object {
        @Volatile
        var instance: RemoteControlService? = null
    }
}`,
  },
  {
    id: 'accessibility-xml',
    label: 'accessibility_config.xml',
    language: 'xml',
    description: 'Place in res/xml/ and register RemoteControlService inside AndroidManifest.xml with BIND_ACCESSIBILITY_SERVICE.',
    code: `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="false"
    android:description="@string/remote_control_description"
    android:notificationTimeout="100" />`,
  },
];

export const SIDELOAD_STEPS: SideloadStep[] = [
  {
    step: '01',
    title: 'Build one APK in Android Studio',
    description: 'Open your Kotlin project and select Build → Build Bundle(s) / APK(s) → Build APK(s). One single APK works as both the Host and Viewer app.',
    tip: 'Sign a release build with your own keystore so future updates install cleanly over the old app without wiping permissions.',
  },
  {
    step: '02',
    title: 'Send it wirelessly to both phones',
    description: 'Transfer the app-debug.apk (or app-release.apk) to both Android devices using Quick Share / Nearby Share, Google Drive, or USB.',
    tip: 'Tap the APK on each phone and approve "Install unknown apps" for your browser or Files app once.',
  },
  {
    step: '03',
    title: 'Unlock Restricted Settings (Android 13–15)',
    description: 'Because the app is sideloaded, Android grays out the Accessibility toggle at first. Open Settings → Apps → MirrorLink → tap the ⋮ menu (top right) → Allow restricted settings.',
    tip: 'After confirming your fingerprint/PIN, the toggle under Accessibility → Installed apps unlocks immediately.',
  },
  {
    step: '04',
    title: 'Pair & control privately anytime',
    description: 'On the phone you want to access, enable RemoteControlService once, grant the screen-share prompt, and enter the 6-digit code on your other phone.',
    tip: 'Keep a persistent Stop button and never disable the Android lock screen—only approve connections from your own device.',
  },
];

export const PRODUCTION_ESSENTIALS: ProductionEssential[] = [
  {
    number: '01',
    title: 'STUN alone fails on ~20% of mobile networks',
    summary: 'Two phones on different 4G/5G carriers sit behind symmetric NAT firewalls and cannot connect peer-to-peer reliably without a TURN relay.',
    detail: 'Plan a self-hosted coturn server or managed TURN service (Cloudflare Calls, Metered, or LiveKit) with short-lived HMAC credentials.',
    recommendation: 'Start with free Google STUN for Wi-Fi tests, add TURN before inviting external testers.',
  },
  {
    number: '02',
    title: '6-digit codes need server-side hardening',
    summary: 'One million combinations (000000–999999) can be guessed quickly if you do not throttle attempts and expire codes promptly.',
    detail: 'Enforce 5-minute TTL, single-use invalidation on connect, max 5–8 attempts/minute per client, and always require a manual Approve tap on the host phone.',
    recommendation: 'Optional upgrade: generate QR codes encoding the session token alongside the numeric fallback.',
  },
  {
    number: '03',
    title: 'Android 14 & 15 screen-capture changes',
    summary: 'Google tightened MediaProjection starting in API 34: tokens cannot be reused for multiple sessions and partial single-app sharing is now offered by default.',
    detail: 'Design your app so the user taps "Share" fresh each session, handle MediaProjection.Callback.onStop() cleanly, and expect black frames on FLAG_SECURE apps.',
    recommendation: 'Test on a physical Android 14/15 device early — emulators hide several foreground-service edge cases.',
  },
  {
    number: '04',
    title: 'View-only MVP vs remote touch control',
    summary: 'Viewing the screen needs MediaProjection only. Remotely tapping or swiping requires AccessibilityService, which undergoes strict Google Play policy review.',
    detail: 'Shipping v1 as view-only with a live pointer overlay (just like the demo above) lets you validate pairing UX and video quality fast before adding touch injection.',
    recommendation: 'Start with view-only + live tap highlight; add AccessibilityService as an optional opt-in module.',
  },
];
