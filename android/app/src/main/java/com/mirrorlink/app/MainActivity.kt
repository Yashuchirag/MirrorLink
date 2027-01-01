package com.mirrorlink.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.MotionEvent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.mirrorlink.app.capture.ScreenCaptureService
import com.mirrorlink.app.control.RemoteControlService
import com.mirrorlink.app.network.SignalingClient
import com.mirrorlink.app.storage.SavedHost
import com.mirrorlink.app.storage.TrustStore
import com.mirrorlink.app.storage.TrustedViewer
import com.mirrorlink.app.webrtc.WebRtcEngine
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoTrack
import kotlin.math.hypot

private val ObsidianBg = Color(0xFF0E1013)
private val ElevatedCard = Color(0xFF171A1F)
private val KeycapBg = Color(0xFF1F232A)
private val Hairline = Color(0x2BFFFFFF)
private val Vermilion = Color(0xFFE8491B)
private val VermilionBright = Color(0xFFFF7A52)
private val LiveGreen = Color(0xFF1FD193)
private val TextPrimary = Color(0xFFF5F7FA)
private val TextMuted = Color(0xFFC2C9D4)

class MainActivity : ComponentActivity() {

    private lateinit var store: TrustStore
    private lateinit var signaling: SignalingClient
    private lateinit var webRtc: WebRtcEngine

    private var activeRole by mutableStateOf("host")
    private var serverUrl by mutableStateOf("")
    private var deviceName by mutableStateOf("")
    private var hostDeviceKey by mutableStateOf("")
    private var sessionCode by mutableStateOf("")
    private var statusText by mutableStateOf("Connecting signaling...")
    private var errorText by mutableStateOf<String?>(null)
    private var wsOnline by mutableStateOf(false)
    private var hostToken by mutableStateOf("")
    private var hostOnline by mutableStateOf(false)
    private var streaming by mutableStateOf(false)
    private var pendingViewerName by mutableStateOf<String?>(null)
    private var pendingViewerCode by mutableStateOf<String?>(null)
    private var activeViewerTokenId by mutableStateOf<String?>(null)
    private var remoteTrack by mutableStateOf<VideoTrack?>(null)
    private var savedHosts by mutableStateOf<List<SavedHost>>(emptyList())
    private var onlineKeys by mutableStateOf<Set<String>>(emptySet())
    private var trustedViewers by mutableStateOf<List<TrustedViewer>>(emptyList())
    private var showServerSettings by mutableStateOf(false)
    private var updateRequiredMessage by mutableStateOf<String?>(null)
    private var updateDownloadUrl by mutableStateOf("")
    private var installedVersionName by mutableStateOf("1.1.2")
    private var installedVersionCode by mutableStateOf(4)

    private var pendingProjectionData: Intent? = null
    private var surfaceRenderer: SurfaceViewRenderer? = null

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            requestScreenCaptureIntent()
        }

    private val captureLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == Activity.RESULT_OK && result.data != null) {
                pendingProjectionData = result.data
                startCaptureServiceAndGoOnline()
            } else {
                errorText = "Screen capture permission was cancelled."
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        store = TrustStore(this)
        serverUrl = store.serverWssUrl
        deviceName = store.deviceName
        hostDeviceKey = store.hostDeviceKey
        savedHosts = store.getSavedHosts()
        trustedViewers = store.getTrustedViewers()

        ScreenCaptureService.onForegroundReady = {
            runOnUiThread {
                val data = pendingProjectionData
                if (data != null) {
                    val dm = resources.displayMetrics
                    val targetW = 720
                    val rawH = ((dm.heightPixels.toFloat() / dm.widthPixels.coerceAtLeast(1)) * targetW)
                        .toInt()
                        .coerceIn(720, 1600)
                    val targetH = (rawH / 2) * 2
                    runCatching {
                        webRtc.startScreenCapture(data, targetW, targetH, 30)
                    }.onFailure { err ->
                        errorText = "Could not start screen capture: ${err.message ?: "Android rejected MediaProjection"}."
                    }
                    pendingProjectionData = null
                    registerHostWithServer()
                }
            }
        }

        ScreenCaptureService.onStopRequested = {
            runOnUiThread { stopAllSessions() }
        }

        webRtc = WebRtcEngine(
            context = this,
            onLocalOffer = { sdp -> signaling.sendOffer(sdp) },
            onLocalAnswer = { sdp -> signaling.sendAnswer(sdp) },
            onIceCandidate = { cand -> signaling.sendIce(cand) },
            onRemoteVideoTrack = { track ->
                runOnUiThread {
                    remoteTrack = track
                    streaming = true
                    statusText = "Live stream active"
                    surfaceRenderer?.let { webRtc.attachRenderer(it, track) }
                }
            },
            onConnected = {
                runOnUiThread {
                    streaming = true
                    statusText = "Live stream active"
                }
            },
            onDisconnected = {
                runOnUiThread {
                    streaming = false
                    remoteTrack = null
                    statusText = if (hostOnline) "Online · Ready to pair" else "Disconnected"
                }
            }
        )

        val pkgInfo = runCatching { packageManager.getPackageInfo(packageName, 0) }.getOrNull()
        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo?.longVersionCode?.toInt() ?: 4
        } else {
            @Suppress("DEPRECATION")
            pkgInfo?.versionCode ?: 4
        }
        val versionName = pkgInfo?.versionName ?: "1.1.2"
        installedVersionCode = versionCode
        installedVersionName = versionName

        signaling = SignalingClient(
            appVersionCode = versionCode,
            appVersionName = versionName,
            onConnected = {
                wsOnline = true
                errorText = null
                statusText = if (hostOnline) "Online · Ready to pair" else "Signaling ready"
                if (activeRole == "host" && hostOnline && hostToken.isNotEmpty()) {
                    signaling.reclaimHost(hostDeviceKey, hostToken)
                }
                refreshPresence()
            },
            onDisconnected = {
                wsOnline = false
                if (!hostOnline) {
                    statusText = "Server offline · Tap Server to configure"
                } else {
                    statusText = "Reconnecting signaling..."
                }
            },
            onError = { message ->
                errorText = message
            },
            onMessage = { msg -> handleSignalingMessage(msg) }
        )

        signaling.connect(serverUrl)

        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Vermilion,
                    background = ObsidianBg,
                    surface = ElevatedCard,
                    onPrimary = Color.White,
                    onBackground = TextPrimary,
                    onSurface = TextPrimary,
                    onSurfaceVariant = TextMuted
                )
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = ObsidianBg,
                    contentColor = TextPrimary
                ) {
                    MirrorLinkAppScreen()
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        ScreenCaptureService.onForegroundReady = null
        ScreenCaptureService.onStopRequested = null
        signaling.endSession()
        signaling.disconnect()
        webRtc.release()
    }

    private fun startHostFlow() {
        errorText = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                return
            }
        }
        requestScreenCaptureIntent()
    }

    private fun requestScreenCaptureIntent() {
        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        captureLauncher.launch(mpm.createScreenCaptureIntent())
    }

    private fun startCaptureServiceAndGoOnline() {
        val intent = Intent(this, ScreenCaptureService::class.java).apply {
            action = ScreenCaptureService.ACTION_START
        }
        ContextCompat.startForegroundService(this, intent)
    }

    private fun registerHostWithServer() {
        val normalized = SignalingClient.normalizeWssUrl(serverUrl)
        if (normalized == null) {
            errorText = "Enter a valid Server URL (wss://your-app.run.app/ws) under Server first."
            return
        }
        serverUrl = normalized
        store.serverWssUrl = normalized
        signaling.createHost(
            deviceKey = hostDeviceKey,
            hostToken = hostToken,
            deviceName = deviceName,
            trustedViewers = store.trustedViewersJson(),
            revokedTokenIds = store.revokedIdsJson()
        )
        if (!signaling.isConnected) {
            signaling.connect(normalized, forceReconnect = true)
            statusText = "Connecting server to generate code..."
        } else {
            statusText = "Generating one-time pairing code..."
        }
    }

    private fun stopAllSessions() {
        signaling.endSession()
        webRtc.closePeer()
        webRtc.stopScreenCapture()
        stopService(Intent(this, ScreenCaptureService::class.java))
        hostOnline = false
        streaming = false
        sessionCode = ""
        hostToken = ""
        pendingViewerName = null
        activeViewerTokenId = null
        remoteTrack = null
        statusText = if (wsOnline) "Signaling ready" else "Disconnected"
    }

    private fun refreshPresence() {
        if (!wsOnline || savedHosts.isEmpty()) return
        val arr = JSONArray()
        savedHosts.forEach { h ->
            arr.put(
                JSONObject()
                    .put("deviceKey", h.deviceKey)
                    .put("tokenId", h.tokenId)
                    .put("trustToken", h.trustToken)
            )
        }
        signaling.checkPresence(arr)
    }

    private fun handleSignalingMessage(msg: JSONObject) {
        when (msg.optString("type")) {
            "client:ok" -> {
                updateRequiredMessage = null
            }

            "app:update_required" -> {
                val message = msg.optString(
                    "message",
                    "This version of MirrorLink is outdated and disabled. Install the latest APK to continue."
                )
                updateDownloadUrl = msg.optString("downloadUrl", "").trim()
                updateRequiredMessage = message
                webRtc.closePeer()
                webRtc.stopScreenCapture()
                stopService(Intent(this, ScreenCaptureService::class.java))
                hostOnline = false
                streaming = false
                remoteTrack = null
                activeViewerTokenId = null
                pendingViewerName = null
                sessionCode = ""
                statusText = "Update required"
            }

            "host:created" -> {
                hostToken = msg.optString("hostToken", "")
                sessionCode = msg.optString("sessionCode", msg.optString("code", ""))
                hostOnline = true
                pendingViewerName = null
                errorText = null
                statusText = "Online · Ready to pair"
            }

            "host:code_rotated" -> {
                sessionCode = msg.optString("sessionCode", sessionCode)
            }

            "host:reclaimed" -> {
                sessionCode = msg.optString("sessionCode", sessionCode)
                hostOnline = true
            }

            "host:pair_request" -> {
                pendingViewerName = msg.optString("viewerDeviceName", "Viewer Device")
                pendingViewerCode = msg.optString("code", "")
                statusText = "Approval requested"
            }

            "host:request_cleared" -> {
                pendingViewerName = null
                statusText = "Online · Ready to pair"
            }

            "host:paired" -> {
                val viewerName = msg.optString("viewerDeviceName", "Viewer Device")
                val tokenId = msg.optString("tokenId", "")
                val tokenHash = msg.optString("tokenHash", "")
                val isTrusted = msg.optBoolean("isTrustedReconnect", false)
                if (tokenId.isNotEmpty()) {
                    activeViewerTokenId = tokenId
                }
                if (tokenId.isNotEmpty() && tokenHash.isNotEmpty() && !isTrusted) {
                    val now = System.currentTimeMillis()
                    store.upsertTrustedViewer(TrustedViewer(tokenId, tokenHash, viewerName, now, now))
                    trustedViewers = store.getTrustedViewers()
                }
                val newCode = msg.optString("newSessionCode", "")
                if (newCode.isNotEmpty()) sessionCode = newCode
                pendingViewerName = null
                statusText = "Connected to $viewerName"
                webRtc.createPeerConnection(isHost = true)
                webRtc.createAndSendOffer()
            }

            "host:revoked" -> {
                val revokedId = msg.optString("tokenId", "")
                val wasActive = msg.optBoolean("disconnectedActive", false) ||
                    (revokedId.isNotEmpty() && revokedId == activeViewerTokenId)
                if (wasActive) {
                    webRtc.closePeer()
                    streaming = false
                    remoteTrack = null
                    pendingViewerName = null
                    activeViewerTokenId = null
                    statusText = if (hostOnline) "Access revoked · Ready to pair" else "Access revoked"
                }
            }

            "viewer:presence" -> {
                val arr = msg.optJSONArray("onlineKeys") ?: JSONArray()
                val set = mutableSetOf<String>()
                for (i in 0 until arr.length()) set.add(arr.getString(i))
                onlineKeys = set
            }

            "viewer:waiting_approval" -> {
                errorText = null
                statusText = "Waiting for host approval..."
            }

            "viewer:approved" -> {
                val key = msg.optString("deviceKey", "")
                val hostName = msg.optString("hostDeviceName", "Host Device")
                val token = msg.optString("trustToken", "")
                val tokenId = msg.optString("tokenId", "")
                if (key.isNotEmpty() && token.isNotEmpty() && tokenId.isNotEmpty()) {
                    store.upsertSavedHost(
                        SavedHost(key, hostName, token, tokenId, System.currentTimeMillis())
                    )
                    savedHosts = store.getSavedHosts()
                }
                errorText = null
                statusText = "Connecting live screen..."
                webRtc.createPeerConnection(isHost = false)
            }

            "viewer:rejected" -> {
                errorText = msg.optString("message", "The host declined access.")
                statusText = "Declined"
            }

            "viewer:revoked" -> {
                val key = msg.optString("deviceKey", "")
                if (key.isNotEmpty()) {
                    store.removeSavedHost(key)
                    savedHosts = store.getSavedHosts()
                }
                webRtc.closePeer()
                surfaceRenderer = null
                streaming = false
                remoteTrack = null
                statusText = "Access revoked"
                errorText = msg.optString("message", "Saved access was revoked by the host. Pair again with a new 6-digit code.")
            }

            "webrtc:offer" -> {
                val sdp = msg.optJSONObject("payload")?.optString("sdp", "").orEmpty()
                if (sdp.isNotEmpty()) webRtc.handleRemoteOffer(sdp)
            }

            "webrtc:answer" -> {
                val sdp = msg.optJSONObject("payload")?.optString("sdp", "").orEmpty()
                if (sdp.isNotEmpty()) webRtc.handleRemoteAnswer(sdp)
            }

            "webrtc:ice" -> {
                val payload = msg.optJSONObject("payload") ?: return
                webRtc.handleRemoteIce(payload)
            }

            "session:pointer" -> {
                if (activeRole == "host") {
                    val x = msg.optDouble("x", 0.5).toFloat()
                    val y = msg.optDouble("y", 0.5).toFloat()
                    RemoteControlService.instance?.dispatchTap(x, y)
                }
            }

            "session:gesture" -> {
                if (activeRole == "host") {
                    val kind = msg.optString("kind", "tap")
                    val x1 = msg.optDouble("x1", 0.5).toFloat()
                    val y1 = msg.optDouble("y1", 0.5).toFloat()
                    val x2 = msg.optDouble("x2", x1.toDouble()).toFloat()
                    val y2 = msg.optDouble("y2", y1.toDouble()).toFloat()
                    if (kind == "swipe") {
                        RemoteControlService.instance?.dispatchSwipe(x1, y1, x2, y2)
                    } else {
                        RemoteControlService.instance?.dispatchTap(x1, y1)
                    }
                }
            }

            "session:nav" -> {
                if (activeRole == "host") {
                    val action = msg.optString("action", "")
                    RemoteControlService.instance?.performNav(action)
                }
            }

            "peer:disconnected" -> {
                webRtc.closePeer()
                streaming = false
                remoteTrack = null
                pendingViewerName = null
                activeViewerTokenId = null
                statusText = if (hostOnline) "Online · Ready to pair" else "Peer disconnected"
            }

            "error" -> {
                errorText = msg.optString("message", "Connection error")
            }
        }
    }

    private fun normalizeDeviceKey(input: String): String {
        val raw = input.uppercase().replace(Regex("[^A-Z0-9]"), "")
        val digits = if (raw.startsWith("ML")) raw.drop(2).take(6) else raw.replace(Regex("\\D"), "").take(6)
        return when {
            digits.length > 3 -> "ML-${digits.substring(0, 3)}-${digits.substring(3)}"
            digits.isNotEmpty() -> "ML-$digits"
            else -> ""
        }
    }

    private val deviceKeyVisualTransformation = VisualTransformation { text ->
        val digits = text.text
        val out = StringBuilder()
        for (i in digits.indices) {
            out.append(digits[i])
            if (i == 2 && i != digits.lastIndex) out.append('-')
        }
        val offsetTranslator = object : OffsetMapping {
            override fun originalToTransformed(offset: Int): Int {
                val clamped = offset.coerceIn(0, digits.length)
                return if (clamped <= 3) clamped else (clamped + 1).coerceAtMost(out.length)
            }

            override fun transformedToOriginal(offset: Int): Int {
                val clamped = offset.coerceIn(0, out.length)
                return if (clamped <= 3) clamped else (clamped - 1).coerceAtMost(digits.length)
            }
        }
        TransformedText(AnnotatedString(out.toString()), offsetTranslator)
    }

    private fun copyToClipboard(label: String, value: String) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, value))
        Toast.makeText(this, "$label copied", Toast.LENGTH_SHORT).show()
    }

    @Composable
    private fun MirrorLinkAppScreen() {
        var viewerKeyDigits by remember { mutableStateOf("") }
        var viewerCodeInput by remember { mutableStateOf("") }

        LaunchedEffect(activeRole, wsOnline, savedHosts.size) {
            while (activeRole == "viewer" && wsOnline && savedHosts.isNotEmpty()) {
                refreshPresence()
                delay(5000L)
            }
        }

        // Full-screen update lock screen when server requires a newer APK version
        val blockedMsg = updateRequiredMessage
        if (blockedMsg != null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianBg)
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(22.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Vermilion.copy(alpha = 0.6f), RoundedCornerShape(22.dp))
                        .padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text(
                        text = "Update Required",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                    Text(
                        text = blockedMsg,
                        fontSize = 13.sp,
                        color = TextMuted
                    )
                    Text(
                        text = "Installed: v$installedVersionName (build $installedVersionCode)",
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp,
                        color = TextMuted
                    )
                    if (updateDownloadUrl.startsWith("https://") || updateDownloadUrl.startsWith("http://")) {
                        Button(
                            onClick = {
                                runCatching {
                                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(updateDownloadUrl)))
                                }.onFailure {
                                    Toast.makeText(this@MainActivity, "Open GitHub Releases to download the latest APK.", Toast.LENGTH_LONG).show()
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text("Download Latest APK", fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                    }
                    OutlinedButton(
                        onClick = {
                            updateRequiredMessage = null
                            statusText = "Checking server..."
                            signaling.connect(serverUrl, forceReconnect = true)
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text("Check Again", color = Color.White)
                    }
                }
            }
            return
        }

        // Full-screen live remote viewer overlay when streaming as Viewer
        val currentTrack = remoteTrack
        if (activeRole == "viewer" && streaming && currentTrack != null) {
            RemoteViewerScreen(
                track = currentTrack,
                onGesture = { kind, x1, y1, x2, y2 ->
                    signaling.sendGesture(kind, x1, y1, x2, y2)
                },
                onNav = { action -> signaling.sendNav(action) },
                onDisconnect = { stopAllSessions() }
            )
            return
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            // Top Brand Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "MirrorLink",
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                        Text(
                            text = "v$installedVersionName",
                            fontFamily = FontFamily.Monospace,
                            fontSize = 11.sp,
                            color = TextMuted
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(if (wsOnline) LiveGreen else Vermilion)
                        )
                        Text(text = statusText, fontSize = 12.sp, color = TextMuted)
                    }
                }
                OutlinedButton(
                    onClick = { showServerSettings = !showServerSettings },
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text(
                        text = if (showServerSettings) "Hide Server" else "Server",
                        fontSize = 12.sp,
                        color = Color.White
                    )
                }
            }

            if (showServerSettings) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Hairline, RoundedCornerShape(16.dp))
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Signaling Server (WSS)",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = TextPrimary
                    )
                    Text(
                        text = "Use your publicly published MirrorLink URL (ends in /ws). Private AI Studio preview links (ais-pre-...) require browser login and won't work in the APK.",
                        fontSize = 11.sp,
                        color = TextMuted
                    )
                    OutlinedTextField(
                        value = serverUrl,
                        onValueChange = { serverUrl = it },
                        singleLine = true,
                        placeholder = { Text("wss://your-app.run.app/ws", color = TextMuted) },
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Vermilion,
                            unfocusedBorderColor = Hairline,
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        )
                    )
                    Button(
                        onClick = {
                            val normalized = SignalingClient.normalizeWssUrl(serverUrl)
                            if (normalized == null) {
                                errorText = "Enter a valid wss:// or https:// server URL."
                                return@Button
                            }
                            serverUrl = normalized
                            store.serverWssUrl = normalized
                            errorText = null
                            statusText = "Connecting signaling..."
                            signaling.connect(normalized, forceReconnect = true)
                            showServerSettings = false
                            Toast.makeText(this@MainActivity, "Reconnecting to server...", Toast.LENGTH_SHORT).show()
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text("Save & Reconnect", color = Color.White)
                    }
                }
            }

            // Role Switcher
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ElevatedCard)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("host" to "Share This Screen", "viewer" to "Connect to Device").forEach { (id, label) ->
                    val selected = activeRole == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) Vermilion else Color.Transparent)
                            .clickable {
                                if (activeRole != id) {
                                    stopAllSessions()
                                    activeRole = id
                                    if (id == "viewer") refreshPresence()
                                }
                            }
                            .padding(vertical = 12.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (selected) Color.White else TextMuted
                        )
                    }
                }
            }

            errorText?.let { msg ->
                Surface(
                    color = Vermilion.copy(alpha = 0.16f),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, Vermilion.copy(alpha = 0.5f), RoundedCornerShape(14.dp))
                ) {
                    Text(
                        text = msg,
                        color = Color.White,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(14.dp)
                    )
                }
            }

            if (activeRole == "host") {
                // Device Identity Card
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Hairline, RoundedCornerShape(20.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text("This Device", fontSize = 12.sp, color = TextMuted)
                    OutlinedTextField(
                        value = deviceName,
                        onValueChange = {
                            deviceName = it.take(32)
                            store.deviceName = deviceName
                        },
                        label = { Text("Device name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Vermilion,
                            unfocusedBorderColor = Hairline,
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        )
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(KeycapBg)
                            .clickable { copyToClipboard("Device Key", hostDeviceKey) }
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Permanent Device Key", fontSize = 11.sp, color = TextMuted)
                            Text(
                                text = hostDeviceKey,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                        }
                        Text("Copy", fontSize = 12.sp, color = Vermilion, fontWeight = FontWeight.SemiBold)
                    }

                    // One-Time Pairing Code
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.Black.copy(alpha = 0.45f))
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("One-time pairing code (this session)", fontSize = 12.sp, color = TextMuted)
                        val digits = if (sessionCode.length == 6) sessionCode else "------"
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            digits.forEach { ch ->
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(50.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(KeycapBg)
                                        .border(1.dp, Hairline, RoundedCornerShape(10.dp)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = ch.toString(),
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 22.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (sessionCode.length == 6) Color.White else TextMuted
                                    )
                                }
                            }
                        }

                        if (!hostOnline) {
                            Button(
                                onClick = { startHostFlow() },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text("Go Online & Share Screen", fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = { copyToClipboard("Pairing Code", sessionCode) },
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Copy Code", color = Color.White)
                                }
                                OutlinedButton(
                                    onClick = { signaling.rotateCode() },
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("New Code", color = Color.White)
                                }
                                Button(
                                    onClick = { stopAllSessions() },
                                    colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Stop", color = Color.White)
                                }
                            }
                        }
                    }

                    // Dual-consent approval prompt
                    if (pendingViewerName != null) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(Vermilion.copy(alpha = 0.14f))
                                .border(1.dp, Vermilion, RoundedCornerShape(14.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = "$pendingViewerName wants to access this device",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White
                            )
                            Text(
                                text = "Code ${pendingViewerCode.orEmpty()} matched. Approving saves this viewer under Trusted Viewers.",
                                fontSize = 12.sp,
                                color = TextMuted
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { signaling.respondToRequest(true) },
                                    modifier = Modifier.weight(1f),
                                    colors = ButtonDefaults.buttonColors(containerColor = LiveGreen),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Allow & Save", color = Color.White)
                                }
                                OutlinedButton(
                                    onClick = { signaling.respondToRequest(false) },
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Decline", color = Color.White)
                                }
                            }
                        }
                    }

                    // Remote Touch Accessibility Shortcut
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(KeycapBg)
                            .padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Remote Touch Control",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = TextPrimary
                            )
                            Text(
                                text = if (RemoteControlService.isEnabled) "Enabled via Accessibility" else "View-only (tap to enable control)",
                                fontSize = 11.sp,
                                color = if (RemoteControlService.isEnabled) LiveGreen else TextMuted
                            )
                        }
                        OutlinedButton(
                            onClick = {
                                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                            },
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Settings", fontSize = 12.sp, color = Color.White)
                        }
                    }
                }

                // Trusted Viewers List
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Hairline, RoundedCornerShape(20.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Trusted Viewers (${trustedViewers.size})",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = TextPrimary
                    )
                    if (trustedViewers.isEmpty()) {
                        Text(
                            text = "Approved viewers appear here so you can revoke access anytime.",
                            fontSize = 12.sp,
                            color = TextMuted
                        )
                    } else {
                        trustedViewers.forEach { viewer ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(KeycapBg)
                                    .border(1.dp, Hairline, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Text(
                                        text = viewer.deviceName,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = TextPrimary
                                    )
                                    Text(
                                        text = if (viewer.tokenId == activeViewerTokenId) "Currently connected" else "Trusted · One-tap reconnect",
                                        fontSize = 11.sp,
                                        color = if (viewer.tokenId == activeViewerTokenId) LiveGreen else TextMuted
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Vermilion.copy(alpha = 0.2f))
                                        .border(1.dp, VermilionBright.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                                        .clickable {
                                            val isActive = viewer.tokenId == activeViewerTokenId
                                            store.revokeTrustedViewer(viewer.tokenId)
                                            trustedViewers = store.getTrustedViewers()
                                            signaling.revokeToken(viewer.tokenId)
                                            if (isActive) {
                                                webRtc.closePeer()
                                                streaming = false
                                                remoteTrack = null
                                                pendingViewerName = null
                                                activeViewerTokenId = null
                                                statusText = if (hostOnline) "Access revoked · Ready to pair" else "Access revoked"
                                            }
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Access revoked. New 6-digit code required to reconnect.",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                        .padding(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Text(
                                        text = "Revoke",
                                        fontSize = 12.sp,
                                        color = VermilionBright,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                        }
                        Text(
                            text = "Revoking disconnects that viewer immediately and requires a new 6-digit code next time. Tap Stop above to end a session while keeping one-tap access.",
                            fontSize = 12.sp,
                            color = TextMuted
                        )
                    }
                }
            } else {
                // Saved Devices List
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Hairline, RoundedCornerShape(20.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Saved Devices (${savedHosts.size})",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = TextPrimary
                        )
                        if (savedHosts.isNotEmpty()) {
                            Text(
                                text = "Refresh",
                                fontSize = 12.sp,
                                color = VermilionBright,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clickable {
                                    if (!signaling.isConnected) {
                                        signaling.connect(serverUrl, forceReconnect = true)
                                    } else {
                                        refreshPresence()
                                    }
                                }
                            )
                        }
                    }
                    if (savedHosts.isEmpty()) {
                        Text(
                            text = "Connect once below and your host phone will save here for one-tap access.",
                            fontSize = 12.sp,
                            color = TextMuted
                        )
                    } else {
                        savedHosts.forEach { host ->
                            val isOnline = onlineKeys.contains(host.deviceKey)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(KeycapBg)
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        if (isOnline) {
                                            Box(
                                                modifier = Modifier
                                                    .size(7.dp)
                                                    .clip(CircleShape)
                                                    .background(LiveGreen)
                                            )
                                        }
                                        Text(
                                            text = host.deviceName,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = TextPrimary
                                        )
                                    }
                                    Text(
                                        text = "${host.deviceKey} · ${if (isOnline) "Online" else "Offline"}",
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 11.sp,
                                        color = if (isOnline) LiveGreen else TextMuted
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Button(
                                        onClick = {
                                            errorText = null
                                            statusText = "Reconnecting..."
                                            signaling.joinWithTrust(
                                                host.deviceKey,
                                                host.tokenId,
                                                host.trustToken,
                                                deviceName
                                            )
                                            if (!signaling.isConnected) {
                                                signaling.connect(serverUrl, forceReconnect = true)
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                                        shape = RoundedCornerShape(8.dp)
                                    ) {
                                        Text("Connect", fontSize = 12.sp, color = Color.White)
                                    }
                                    Text(
                                        text = "Delete",
                                        fontSize = 12.sp,
                                        color = TextMuted,
                                        modifier = Modifier.clickable {
                                            store.removeSavedHost(host.deviceKey)
                                            savedHosts = store.getSavedHosts()
                                        }
                                    )
                                }
                            }
                        }
                    }
                }

                // Pair New Device (Two-Key Form)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(ElevatedCard)
                        .border(1.dp, Hairline, RoundedCornerShape(20.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Pair a new device",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = TextPrimary
                    )
                    OutlinedTextField(
                        value = viewerKeyDigits,
                        onValueChange = { raw ->
                            val cleaned = raw.uppercase().let {
                                if (it.startsWith("ML")) it.drop(2) else it
                            }.filter(Char::isDigit).take(6)
                            viewerKeyDigits = cleaned
                        },
                        label = { Text("1. Host Device Key (6 digits)") },
                        prefix = {
                            Text(
                                text = "ML-",
                                fontFamily = FontFamily.Monospace,
                                color = TextMuted
                            )
                        },
                        placeholder = { Text("482-915", color = TextMuted) },
                        visualTransformation = deviceKeyVisualTransformation,
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Vermilion,
                            unfocusedBorderColor = Hairline,
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        )
                    )
                    OutlinedTextField(
                        value = viewerCodeInput,
                        onValueChange = { viewerCodeInput = it.filter(Char::isDigit).take(6) },
                        label = { Text("2. One-Time Pairing Code (6 digits)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Vermilion,
                            unfocusedBorderColor = Hairline,
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White
                        )
                    )
                    Button(
                        onClick = {
                            if (viewerKeyDigits.length != 6 || viewerCodeInput.length != 6) {
                                errorText = "Enter all 6 digits of the Host Device Key and the 6-digit pairing code."
                                return@Button
                            }
                            val normKey = "ML-${viewerKeyDigits.substring(0, 3)}-${viewerKeyDigits.substring(3, 6)}"
                            errorText = null
                            signaling.joinWithKeys(normKey, viewerCodeInput, deviceName)
                            if (!signaling.isConnected) {
                                signaling.connect(serverUrl, forceReconnect = true)
                                statusText = "Connecting to pair..."
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text("Pair & Save Device", fontWeight = FontWeight.SemiBold, color = Color.White)
                    }
                }
            }

            Spacer(modifier = Modifier.height(6.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "MirrorLink v$installedVersionName (build $installedVersionCode) · Auto-update verified",
                    fontFamily = FontFamily.Monospace,
                    fontSize = 11.sp,
                    color = TextMuted
                )
            }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    @Composable
    private fun RemoteViewerScreen(
        track: VideoTrack,
        onGesture: (String, Float, Float, Float, Float) -> Unit,
        onNav: (String) -> Unit,
        onDisconnect: () -> Unit
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
        ) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    var downX = 0f
                    var downY = 0f
                    SurfaceViewRenderer(ctx).apply {
                        init(webRtc.eglBase.eglBaseContext, null)
                        setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FIT)
                        setEnableHardwareScaler(true)
                        surfaceRenderer = this
                        track.addSink(this)
                        setOnTouchListener { v, event ->
                            val w = v.width.coerceAtLeast(1).toFloat()
                            val h = v.height.coerceAtLeast(1).toFloat()
                            when (event.actionMasked) {
                                MotionEvent.ACTION_DOWN -> {
                                    downX = (event.x / w).coerceIn(0f, 1f)
                                    downY = (event.y / h).coerceIn(0f, 1f)
                                    true
                                }

                                MotionEvent.ACTION_UP -> {
                                    val upX = (event.x / w).coerceIn(0f, 1f)
                                    val upY = (event.y / h).coerceIn(0f, 1f)
                                    val dist = hypot(upX - downX, upY - downY)
                                    if (dist > 0.045f) {
                                        onGesture("swipe", downX, downY, upX, upY)
                                    } else {
                                        onGesture("tap", upX, upY, upX, upY)
                                    }
                                    true
                                }

                                else -> false
                            }
                        }
                    }
                },
                onRelease = { renderer ->
                    runCatching { track.removeSink(renderer) }
                    renderer.release()
                    if (surfaceRenderer === renderer) surfaceRenderer = null
                }
            )

            // Floating Remote Nav Dock
            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 24.dp, start = 16.dp, end = 16.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(ElevatedCard.copy(alpha = 0.92f))
                    .border(1.dp, Hairline, RoundedCornerShape(18.dp))
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedButton(onClick = { onNav("back") }, shape = RoundedCornerShape(10.dp)) {
                    Text("Back", color = Color.White, fontSize = 12.sp)
                }
                OutlinedButton(onClick = { onNav("home") }, shape = RoundedCornerShape(10.dp)) {
                    Text("Home", color = Color.White, fontSize = 12.sp)
                }
                OutlinedButton(onClick = { onNav("recents") }, shape = RoundedCornerShape(10.dp)) {
                    Text("Recents", color = Color.White, fontSize = 12.sp)
                }
                Spacer(modifier = Modifier.width(2.dp))
                Button(
                    onClick = onDisconnect,
                    colors = ButtonDefaults.buttonColors(containerColor = Vermilion),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text("End", color = Color.White, fontSize = 12.sp)
                }
            }
        }
    }
}
