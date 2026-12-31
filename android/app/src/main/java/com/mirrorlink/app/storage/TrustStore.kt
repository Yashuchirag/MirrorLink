package com.mirrorlink.app.storage

import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom

data class SavedHost(
    val deviceKey: String,
    val deviceName: String,
    val trustToken: String,
    val tokenId: String,
    val lastConnectedAt: Long
)

data class TrustedViewer(
    val tokenId: String,
    val tokenHash: String,
    val deviceName: String,
    val pairedAt: Long,
    val lastConnectedAt: Long
)

class TrustStore(context: Context) {

    private val prefs = context.getSharedPreferences("mirrorlink_store", Context.MODE_PRIVATE)

    var serverWssUrl: String
        get() {
            val saved = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_WSS)?.trim().orEmpty()
            if (saved.isEmpty() || saved.contains("ais-pre-") || saved.contains("ais-dev-")) {
                prefs.edit().putString(KEY_SERVER_URL, DEFAULT_SERVER_WSS).apply()
                return DEFAULT_SERVER_WSS
            }
            return saved
        }
        set(value) = prefs.edit().putString(KEY_SERVER_URL, value.trim()).apply()

    var deviceName: String
        get() = prefs.getString(KEY_DEVICE_NAME, defaultDeviceName()) ?: defaultDeviceName()
        set(value) = prefs.edit().putString(KEY_DEVICE_NAME, value.trim().take(32)).apply()

    val hostDeviceKey: String
        get() {
            val existing = prefs.getString(KEY_HOST_DEVICE_KEY, null)
            if (existing != null && Regex("^ML-\\d{3}-\\d{3}$").matches(existing)) {
                return existing
            }
            val generated = generateDeviceKey()
            prefs.edit().putString(KEY_HOST_DEVICE_KEY, generated).apply()
            return generated
        }

    fun getSavedHosts(): List<SavedHost> {
        val raw = prefs.getString(KEY_SAVED_HOSTS, "[]") ?: "[]"
        val out = mutableListOf<SavedHost>()
        runCatching {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                out.add(
                    SavedHost(
                        deviceKey = obj.getString("deviceKey"),
                        deviceName = obj.optString("deviceName", "Host Device"),
                        trustToken = obj.getString("trustToken"),
                        tokenId = obj.getString("tokenId"),
                        lastConnectedAt = obj.optLong("lastConnectedAt", System.currentTimeMillis())
                    )
                )
            }
        }
        return out
    }

    fun upsertSavedHost(host: SavedHost) {
        val next = listOf(host) + getSavedHosts().filterNot { it.deviceKey == host.deviceKey }
        saveHosts(next)
    }

    fun removeSavedHost(deviceKey: String) {
        saveHosts(getSavedHosts().filterNot { it.deviceKey == deviceKey })
    }

    private fun saveHosts(list: List<SavedHost>) {
        val arr = JSONArray()
        list.forEach { h ->
            arr.put(
                JSONObject()
                    .put("deviceKey", h.deviceKey)
                    .put("deviceName", h.deviceName)
                    .put("trustToken", h.trustToken)
                    .put("tokenId", h.tokenId)
                    .put("lastConnectedAt", h.lastConnectedAt)
            )
        }
        prefs.edit().putString(KEY_SAVED_HOSTS, arr.toString()).apply()
    }

    fun getTrustedViewers(): List<TrustedViewer> {
        val raw = prefs.getString(KEY_TRUSTED_VIEWERS, "[]") ?: "[]"
        val out = mutableListOf<TrustedViewer>()
        runCatching {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                out.add(
                    TrustedViewer(
                        tokenId = obj.getString("tokenId"),
                        tokenHash = obj.getString("tokenHash"),
                        deviceName = obj.optString("deviceName", "Viewer Device"),
                        pairedAt = obj.optLong("pairedAt", System.currentTimeMillis()),
                        lastConnectedAt = obj.optLong("lastConnectedAt", System.currentTimeMillis())
                    )
                )
            }
        }
        return out
    }

    fun upsertTrustedViewer(viewer: TrustedViewer) {
        val next = listOf(viewer) + getTrustedViewers().filterNot { it.tokenId == viewer.tokenId }
        saveViewers(next)
    }

    fun revokeTrustedViewer(tokenId: String) {
        saveViewers(getTrustedViewers().filterNot { it.tokenId == tokenId })
        val revoked = getRevokedTokenIds().toMutableSet()
        revoked.add(tokenId)
        val arr = JSONArray()
        revoked.forEach { arr.put(it) }
        prefs.edit().putString(KEY_REVOKED_TOKENS, arr.toString()).apply()
    }

    fun getRevokedTokenIds(): List<String> {
        val raw = prefs.getString(KEY_REVOKED_TOKENS, "[]") ?: "[]"
        val out = mutableListOf<String>()
        runCatching {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) out.add(arr.getString(i))
        }
        return out
    }

    private fun saveViewers(list: List<TrustedViewer>) {
        val arr = JSONArray()
        list.forEach { v ->
            arr.put(
                JSONObject()
                    .put("tokenId", v.tokenId)
                    .put("tokenHash", v.tokenHash)
                    .put("deviceName", v.deviceName)
                    .put("pairedAt", v.pairedAt)
                    .put("lastConnectedAt", v.lastConnectedAt)
            )
        }
        prefs.edit().putString(KEY_TRUSTED_VIEWERS, arr.toString()).apply()
    }

    fun trustedViewersJson(): JSONArray {
        val arr = JSONArray()
        getTrustedViewers().forEach { v ->
            arr.put(
                JSONObject()
                    .put("tokenId", v.tokenId)
                    .put("tokenHash", v.tokenHash)
                    .put("deviceName", v.deviceName)
            )
        }
        return arr
    }

    fun revokedIdsJson(): JSONArray {
        val arr = JSONArray()
        getRevokedTokenIds().forEach { arr.put(it) }
        return arr
    }

    private fun generateDeviceKey(): String {
        val num = 100000 + SecureRandom().nextInt(900000)
        val s = num.toString()
        return "ML-${s.substring(0, 3)}-${s.substring(3, 6)}"
    }

    private fun defaultDeviceName(): String {
        val model = Build.MODEL?.trim().orEmpty()
        return if (model.isNotEmpty()) model.take(28) else "Android Phone"
    }

    companion object {
        const val DEFAULT_SERVER_WSS = "wss://mirrorlink-3nxn.onrender.com/ws"
        private const val KEY_SERVER_URL = "server_wss_url"
        private const val KEY_DEVICE_NAME = "device_name"
        private const val KEY_HOST_DEVICE_KEY = "host_device_key"
        private const val KEY_SAVED_HOSTS = "saved_hosts"
        private const val KEY_TRUSTED_VIEWERS = "trusted_viewers"
        private const val KEY_REVOKED_TOKENS = "revoked_tokens"
    }
}
