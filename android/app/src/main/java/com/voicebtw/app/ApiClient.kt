package com.voicebtw.app

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

// Kotlin port of app/src/api.js + docs/API.md.
// SSE is read with a plain line reader over the OkHttp response body (no okhttp-sse
// dependency): "Kotlin: OkHttp + an EventSource (or a line reader)".

data class SessionInfo(val id: String, val name: String, val link: String)

data class StatusSnapshot(
    val agent: String,
    val backend: String,
    val detail: String,
    val sessions: List<SessionInfo>,
)

data class BtwAck(val id: String, val state: String, val position: Int, val duplicate: Boolean)

data class BtwRecord(
    val id: String,
    val requestId: String?,
    val sessionId: String,
    val question: String,
    val state: String,
    val text: String,
    val error: String?,
    val createdAt: Long,
)

/** One SSE frame. [data] is the parsed JSON payload (empty object for `snapshot`-less pings). */
data class ApiEvent(val id: Long, val type: String, val data: JSONObject)

/** Raw SSE block before JSON parsing — pure string handling, unit-testable on the JVM. */
data class RawSse(val id: Long, val type: String, val dataText: String)

fun parseSseBlock(block: String): RawSse? {
    var id = 0L
    var type = "message"
    val data = mutableListOf<String>()
    for (line in block.split("\n")) {
        when {
            line.startsWith("id:") -> id = line.substringAfter("id:").trim().toLongOrNull() ?: 0L
            line.startsWith("event:") -> type = line.substringAfter("event:").trim()
            line.startsWith("data:") -> data += line.substringAfter("data:").trim()
            // ": ping" comments and retry: lines are ignored
        }
    }
    if (data.isEmpty()) return null
    return RawSse(id, type, data.joinToString("\n"))
}

class ApiException(message: String, val code: String? = null) : Exception(message)

private val FRIENDLY = mapOf(
    "unauthorized" to "The access token was rejected.",
    "agent_offline" to "The coding agent is offline.",
    "unknown_session" to "That session is no longer available.",
    "question_too_long" to "That question is too long.",
    "question_required" to "There was no question to send.",
    "queue_full" to "Too many questions are waiting. Try again in a moment.",
    "stt_not_configured" to "Speech-to-text isn’t set up on the backend.",
    "tts_not_configured" to "Text-to-speech isn’t set up on the backend.",
)

class VoiceBtwApi(backendUrl: String, private val token: String) {
    private val base = backendUrl.trimEnd('/')

    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    // The event stream can idle for minutes; only the server's 15s pings keep it alive.
    private val streamClient = client.newBuilder()
        .readTimeout(0, TimeUnit.SECONDS)
        .build()

    private fun request(path: String): Request.Builder =
        Request.Builder()
            .url(base + path)
            .header("Authorization", "Bearer $token")

    private fun friendly(code: String?, status: Int): ApiException =
        ApiException(FRIENDLY[code] ?: code ?: "Request failed ($status)", code)

    private suspend fun call(req: Request): JSONObject = withContext(Dispatchers.IO) {
        client.newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            val json = try {
                if (text.isBlank()) JSONObject() else JSONObject(text)
            } catch (e: Exception) {
                JSONObject()
            }
            if (!res.isSuccessful) throw friendly(json.optString("error", "").ifBlank { null }, res.code)
            json
        }
    }

    private fun sessionsFrom(arr: JSONArray): List<SessionInfo> =
        List(arr.length()) { i ->
            val o = arr.getJSONObject(i)
            SessionInfo(
                id = o.optString("id"),
                name = o.optString("name").ifBlank { o.optString("id") },
                link = o.optString("link", "idle"),
            )
        }

    private fun snapshotFrom(o: JSONObject): StatusSnapshot = StatusSnapshot(
        agent = o.optString("agent"),
        backend = o.optString("backend"),
        detail = o.optString("detail"),
        sessions = sessionsFrom(o.optJSONArray("sessions") ?: JSONArray()),
    )

    suspend fun health(): JSONObject = call(request("/v1/health").get().build())

    suspend fun sessions(): List<SessionInfo> =
        sessionsFrom(call(request("/v1/sessions").get().build()).optJSONArray("sessions") ?: JSONArray())

    suspend fun status(): StatusSnapshot =
        snapshotFrom(call(request("/v1/status").get().build()))

    suspend fun btw(sessionId: String, question: String, requestId: String): BtwAck {
        val body = JSONObject()
            .put("sessionId", sessionId)
            .put("question", question)
            .put("requestId", requestId)
            .toString()
            .toRequestBody("application/json".toMediaType())
        val o = call(request("/v1/btw").post(body).build())
        return BtwAck(
            id = o.optString("id"),
            state = o.optString("state"),
            position = o.optInt("position", 0),
            duplicate = o.optBoolean("duplicate", false),
        )
    }

    suspend fun result(id: String): BtwRecord {
        val o = call(request("/v1/btw/$id").get().build())
        return BtwRecord(
            id = o.optString("id"),
            requestId = o.optString("requestId").ifBlank { null },
            sessionId = o.optString("sessionId"),
            question = o.optString("question"),
            state = o.optString("state"),
            text = o.optString("text"),
            error = o.optString("error").ifBlank { null },
            createdAt = o.optLong("createdAt", 0L),
        )
    }

    suspend fun cancel(id: String): BtwRecord {
        val body = JSONObject().toString().toRequestBody("application/json".toMediaType())
        val o = call(request("/v1/btw/$id/cancel").post(body).build())
        return BtwRecord(
            id = o.optString("id"),
            requestId = o.optString("requestId").ifBlank { null },
            sessionId = o.optString("sessionId"),
            question = o.optString("question"),
            state = o.optString("state"),
            text = o.optString("text"),
            error = o.optString("error").ifBlank { null },
            createdAt = o.optLong("createdAt", 0L),
        )
    }

    /**
     * Event stream with automatic reconnect (1s → 8s backoff). Resumes from the last
     * event id via Last-Event-ID, so a dropped connection replays what was missed.
     */
    fun events(
        scope: CoroutineScope,
        onEvent: (ApiEvent) -> Unit,
        onState: (String) -> Unit = {},
    ): Job = scope.launch(Dispatchers.IO) {
        var lastId = 0L
        var wait = 1000L
        while (isActive) {
            var response: Response? = null
            try {
                val builder = request("/v1/events").get()
                if (lastId > 0) builder.header("Last-Event-ID", lastId.toString())
                response = streamClient.newCall(builder.build()).execute()
                if (!response.isSuccessful) throw ApiException("HTTP ${response.code}")
                onState("open")
                wait = 1000L
                val source = response.body?.source() ?: throw ApiException("Empty event stream")
                val buf = StringBuilder()
                while (isActive) {
                    val line = source.readUtf8Line() ?: break
                    if (line.isEmpty()) {
                        val raw = parseSseBlock(buf.toString())
                        buf.setLength(0)
                        if (raw != null) {
                            if (raw.id > 0) lastId = raw.id
                            val data = try {
                                JSONObject(raw.dataText)
                            } catch (e: Exception) {
                                JSONObject()
                            }
                            onEvent(ApiEvent(raw.id, raw.type, data))
                        }
                    } else {
                        buf.append(line).append('\n')
                    }
                }
            } catch (e: Exception) {
                if (!isActive) break
            } finally {
                response?.close()
            }
            if (!isActive) break
            onState("closed")
            delay(wait)
            wait = (wait * 2).coerceAtMost(8000L)
        }
    }
}
