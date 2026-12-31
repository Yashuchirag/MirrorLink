package com.mirrorlink.app.network

import android.os.Handler
import android.os.Looper
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class SignalingClient(
    private val appVersionCode: Int,
    private val appVersionName: String,
    private val onConnected: () -> Unit,
    private val onDisconnected: () -> Unit,
    private val onError: (String) -> Unit,
    private val onMessage: (JSONObject) -> Unit
) {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private var socket: WebSocket? = null
    private var lastUrl: String = ""
    private var manualDisconnect = false
    private var reconnectAttempt = 0
    private var reconnectRunnable: Runnable? = null
    private val pendingQueue = mutableListOf<JSONObject>()

    @Volatile
    var isConnected: Boolean = false
        private set

    fun connect(rawUrl: String, forceReconnect: Boolean = false) {
        val cleaned = normalizeWssUrl(rawUrl)
        if (cleaned == null) {
            isConnected = false
            mainHandler.post {
                onError("Invalid server URL. Use wss://your-server.run.app/ws or https://your-server.run.app")
                onDisconnected()
            }
            return
        }

        manualDisconnect = false
        cancelScheduledReconnect()

        if (!forceReconnect && socket != null && lastUrl == cleaned) {
            return
        }

        closeSocketInternal()
        lastUrl = cleaned

        val request = runCatching { Request.Builder().url(cleaned).build() }.getOrElse { err ->
            mainHandler.post {
                onError("Could not connect to server URL: ${err.message ?: "malformed address"}")
                onDisconnected()
            }
            return
        }

        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (webSocket !== socket) return
                isConnected = true
                reconnectAttempt = 0
                webSocket.send(
                    withVersion(JSONObject().put("type", "client:hello")).toString()
                )
                val queued = synchronized(pendingQueue) {
                    val copy = pendingQueue.toList()
                    pendingQueue.clear()
                    copy
                }
                queued.forEach { webSocket.send(withVersion(it).toString()) }
                mainHandler.post { onConnected() }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (webSocket !== socket) return
                val json = runCatching { JSONObject(text) }.getOrNull() ?: return
                mainHandler.post { onMessage(json) }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (webSocket !== socket) return
                socket = null
                isConnected = false
                mainHandler.post {
                    onDisconnected()
                    if (!manualDisconnect) scheduleReconnect()
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (webSocket !== socket) return
                socket = null
                isConnected = false
                val statusCode = response?.code
                val humanError = when {
                    statusCode == 301 || statusCode == 302 || statusCode == 303 ||
                        statusCode == 307 || statusCode == 308 ||
                        statusCode == 401 || statusCode == 403 ->
                        "Server blocked access (HTTP $statusCode — sign-in required). AI Studio preview links (ais-pre-...) require browser login. Publish your app publicly and paste its wss://.../ws URL under Server."

                    statusCode == 404 ->
                        "WebSocket endpoint not found (HTTP 404). Make sure the Server URL ends with /ws."

                    statusCode != null ->
                        "Server rejected connection (HTTP $statusCode). Check the URL under Server."

                    t.message?.contains("UnknownHost", ignoreCase = true) == true ||
                        t.message?.contains("Unable to resolve host", ignoreCase = true) == true ->
                        "Cannot reach server. Check your internet connection and Server URL."

                    else ->
                        "Signaling connection failed: ${t.message ?: "network error"}."
                }
                mainHandler.post {
                    onError(humanError)
                    onDisconnected()
                    if (!manualDisconnect) scheduleReconnect()
                }
            }
        })
    }

    private fun scheduleReconnect() {
        cancelScheduledReconnect()
        val url = lastUrl
        if (url.isEmpty()) return
        val delayMs = (2000L shl reconnectAttempt.coerceAtMost(3)).coerceAtMost(15000L)
        reconnectAttempt += 1
        val runnable = Runnable {
            if (!manualDisconnect && socket == null) {
                connect(url, forceReconnect = true)
            }
        }
        reconnectRunnable = runnable
        mainHandler.postDelayed(runnable, delayMs)
    }

    private fun cancelScheduledReconnect() {
        reconnectRunnable?.let { mainHandler.removeCallbacks(it) }
        reconnectRunnable = null
    }

    private fun closeSocketInternal() {
        isConnected = false
        val old = socket
        socket = null
        old?.close(1000, "Closing")
    }

    private fun withVersion(payload: JSONObject): JSONObject {
        return payload
            .put("clientType", "android")
            .put("appVersionCode", appVersionCode)
            .put("appVersionName", appVersionName)
    }

    fun send(payload: JSONObject, queueIfConnecting: Boolean = false) {
        val enriched = withVersion(payload)
        val ws = socket
        if (ws != null && isConnected) {
            ws.send(enriched.toString())
        } else if (queueIfConnecting) {
            synchronized(pendingQueue) {
                pendingQueue.removeAll { it.optString("type") == enriched.optString("type") }
                pendingQueue.add(enriched)
            }
        }
    }

    fun createHost(
        deviceKey: String,
        hostToken: String,
        deviceName: String,
        trustedViewers: JSONArray,
        revokedTokenIds: JSONArray
    ) {
        send(
            JSONObject()
                .put("type", "host:create")
                .put("deviceKey", deviceKey)
                .put("hostToken", hostToken)
                .put("deviceName", deviceName)
                .put("trustedViewers", trustedViewers)
                .put("revokedTokenIds", revokedTokenIds),
            queueIfConnecting = true
        )
    }

    fun reclaimHost(deviceKey: String, hostToken: String) {
        send(
            JSONObject()
                .put("type", "host:reclaim")
                .put("deviceKey", deviceKey)
                .put("hostToken", hostToken)
        )
    }

    fun rotateCode() {
        send(JSONObject().put("type", "host:rotate_code"))
    }

    fun respondToRequest(approve: Boolean) {
        send(JSONObject().put("type", if (approve) "host:approve" else "host:reject"))
    }

    fun revokeToken(tokenId: String) {
        send(JSONObject().put("type", "host:revoke").put("tokenId", tokenId))
    }

    fun joinWithKeys(deviceKey: String, sessionCode: String, deviceName: String) {
        send(
            JSONObject()
                .put("type", "viewer:join")
                .put("deviceKey", deviceKey)
                .put("sessionCode", sessionCode)
                .put("deviceName", deviceName),
            queueIfConnecting = true
        )
    }

    fun joinWithTrust(deviceKey: String, tokenId: String, trustToken: String, deviceName: String) {
        send(
            JSONObject()
                .put("type", "viewer:join")
                .put("deviceKey", deviceKey)
                .put("tokenId", tokenId)
                .put("trustToken", trustToken)
                .put("deviceName", deviceName),
            queueIfConnecting = true
        )
    }

    fun checkPresence(devices: JSONArray) {
        send(JSONObject().put("type", "viewer:check_presence").put("devices", devices))
    }

    fun sendOffer(sdp: String) {
        send(
            JSONObject()
                .put("type", "webrtc:offer")
                .put("payload", JSONObject().put("type", "offer").put("sdp", sdp))
        )
    }

    fun sendAnswer(sdp: String) {
        send(
            JSONObject()
                .put("type", "webrtc:answer")
                .put("payload", JSONObject().put("type", "answer").put("sdp", sdp))
        )
    }

    fun sendIce(candidate: JSONObject) {
        send(JSONObject().put("type", "webrtc:ice").put("payload", candidate))
    }

    fun sendGesture(kind: String, x1: Float, y1: Float, x2: Float, y2: Float) {
        send(
            JSONObject()
                .put("type", "session:gesture")
                .put("kind", kind)
                .put("x1", x1.toDouble())
                .put("y1", y1.toDouble())
                .put("x2", x2.toDouble())
                .put("y2", y2.toDouble())
        )
    }

    fun sendNav(action: String) {
        send(JSONObject().put("type", "session:nav").put("action", action))
    }

    fun endSession() {
        synchronized(pendingQueue) {
            pendingQueue.clear()
        }
        send(JSONObject().put("type", "session:end"))
    }

    fun disconnect() {
        manualDisconnect = true
        cancelScheduledReconnect()
        synchronized(pendingQueue) {
            pendingQueue.clear()
        }
        closeSocketInternal()
    }

    companion object {
        fun normalizeWssUrl(raw: String): String? {
            var url = raw.trim().trimEnd('/')
            if (url.isEmpty()) return null
            url = when {
                url.startsWith("https://", ignoreCase = true) -> "wss://" + url.substring(8)
                url.startsWith("http://", ignoreCase = true) -> "wss://" + url.substring(7)
                url.startsWith("wss://", ignoreCase = true) -> url
                url.startsWith("ws://", ignoreCase = true) -> url
                else -> "wss://$url"
            }
            if (!url.endsWith("/ws", ignoreCase = true)) {
                val noQuery = url.substringBefore("?").substringBefore("#").trimEnd('/')
                url = "$noQuery/ws"
            }
            return if (url.startsWith("wss://") || url.startsWith("ws://")) url else null
        }
    }
}
