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
    private val onConnected: () -> Unit,
    private val onDisconnected: () -> Unit,
    private val onMessage: (JSONObject) -> Unit
) {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var socket: WebSocket? = null
    private var lastUrl: String = ""

    fun connect(wssUrl: String) {
        val cleaned = wssUrl.trim()
        if (cleaned.isEmpty()) return
        if (socket != null && lastUrl == cleaned) return
        disconnect()
        lastUrl = cleaned

        val request = runCatching { Request.Builder().url(cleaned).build() }.getOrNull() ?: return
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                mainHandler.post { onConnected() }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val json = runCatching { JSONObject(text) }.getOrNull() ?: return
                mainHandler.post { onMessage(json) }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                socket = null
                mainHandler.post { onDisconnected() }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                socket = null
                mainHandler.post { onDisconnected() }
            }
        })
    }

    fun send(payload: JSONObject) {
        socket?.send(payload.toString())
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
                .put("revokedTokenIds", revokedTokenIds)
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
                .put("deviceName", deviceName)
        )
    }

    fun joinWithTrust(deviceKey: String, tokenId: String, trustToken: String, deviceName: String) {
        send(
            JSONObject()
                .put("type", "viewer:join")
                .put("deviceKey", deviceKey)
                .put("tokenId", tokenId)
                .put("trustToken", trustToken)
                .put("deviceName", deviceName)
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
        send(JSONObject().put("type", "session:end"))
    }

    fun disconnect() {
        socket?.close(1000, "Closing")
        socket = null
    }
}
