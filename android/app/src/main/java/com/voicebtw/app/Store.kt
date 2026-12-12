package com.voicebtw.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// Settings + history + connection, persisted in SharedPreferences (the Android analogue
// of the web app's localStorage). JSON via org.json, which ships with Android.

data class Settings(
    val agent: String = "opencode",
    val theme: String = "dark",
    val speed: Float = 1f,
    val voice: String = "warm",
    val input: String = "tap", // tap | hold | handsfree
    val review: Boolean = true,
    val sound: Boolean = true,
    val haptics: Boolean = true,
    val session: Int = 0,
)

data class HistoryItem(
    val id: String,
    val q: String,
    val a: String,
    val ts: Long = 0L,
)

data class Connection(val backend: String = "", val token: String = "") {
    val configured: Boolean get() = backend.isNotBlank() && token.isNotBlank()
}

class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("voice-btw", Context.MODE_PRIVATE)

    fun loadSettings(): Settings {
        val raw = sp.getString("settings", null) ?: return Settings()
        return try {
            val o = JSONObject(raw)
            Settings(
                agent = o.optString("agent", "opencode"),
                theme = o.optString("theme", "dark"),
                speed = o.optDouble("speed", 1.0).toFloat(),
                voice = o.optString("voice", "warm"),
                input = o.optString("input", "tap"),
                review = o.optBoolean("review", true),
                sound = o.optBoolean("sound", true),
                haptics = o.optBoolean("haptics", true),
                session = o.optInt("session", 0),
            )
        } catch (e: Exception) {
            Settings()
        }
    }

    fun saveSettings(s: Settings) {
        val o = JSONObject()
            .put("agent", s.agent).put("theme", s.theme).put("speed", s.speed.toDouble())
            .put("voice", s.voice).put("input", s.input).put("review", s.review)
            .put("sound", s.sound).put("haptics", s.haptics).put("session", s.session)
        sp.edit().putString("settings", o.toString()).apply()
    }

    fun loadHistory(): MutableList<HistoryItem>? {
        val raw = sp.getString("history", null) ?: return null
        return try {
            val arr = JSONArray(raw)
            MutableList(arr.length()) { i ->
                val o = arr.getJSONObject(i)
                HistoryItem(o.optString("id"), o.optString("q"), o.optString("a"), o.optLong("ts", 0L))
            }
        } catch (e: Exception) {
            null
        }
    }

    fun saveHistory(items: List<HistoryItem>) {
        val arr = JSONArray()
        items.take(30).forEach { it ->
            arr.put(JSONObject().put("id", it.id).put("q", it.q).put("a", it.a).put("ts", it.ts))
        }
        sp.edit().putString("history", arr.toString()).apply()
    }

    fun loadConnection(): Connection {
        val raw = sp.getString("connection", null) ?: return Connection()
        return try {
            val o = JSONObject(raw)
            Connection(o.optString("backend", ""), o.optString("token", ""))
        } catch (e: Exception) {
            Connection()
        }
    }

    fun saveConnection(c: Connection) {
        val o = JSONObject().put("backend", c.backend).put("token", c.token)
        sp.edit().putString("connection", o.toString()).apply()
    }
}
