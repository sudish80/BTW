package com.voicebtw.app

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/*
 * Voice BTW — Android/Compose port of app/src/VoiceBtwMobile.jsx.
 *
 * State model (same names as the React version):
 *   phase = Idle | Listening | Review | Thinking | Speaking
 *   link  = Working | Done | BuildError | Offline | Idle   (per selected session)
 *   mood  = derived (Happy on done, Worried on buildError, Sleepy after idle, Offline)
 *   sheet = null | History | Settings                       (ModalBottomSheet)
 *
 * Live mode: save a backend URL + token in Settings (or open the
 * voicebtw://connect?backend=…&token=… deep link). Without them the app runs in demo mode.
 * Kotlin platform hooks used here: TextToSpeech (Speaker), SpeechRecognizer with
 * EXTRA_PARTIAL_RESULTS (LiveRecognizer), ModalBottomSheet, haptics, ClipboardManager.
 */

private data class DemoQA(val q: String, val a: String)

private val DEMO = listOf(
    DemoQA(
        "Why did you choose PostgreSQL?",
        "Your app has relational data: users, products and orders. I set the tables up in `db/schema.ts` so those links stay easy to manage as the shop grows.",
    ),
    DemoQA(
        "What are you changing right now?",
        "I’m wiring login into the checkout flow. Right now I’m editing `auth/session.ts` so a signed-in cart survives a refresh.",
    ),
    DemoQA(
        "Could this slow the app down?",
        "Not at all yet. The one risk is the orders list, so I added an index in `db/indexes.ts` and I’ll paginate it next.",
    ),
)

private val PAST = listOf(
    HistoryItem("-1", "Why this library for payments?", "Its docs cover refunds and webhooks, and I can test everything with `payments/stripe.ts` in sandbox mode."),
    HistoryItem("-2", "Are you using local storage?", "No. Sessions live in the database, and only a small token stays in the browser."),
)

private val SUGGESTIONS = listOf(
    "What are you working on right now?",
    "What did you just change?",
    "Anything I should worry about?",
)

private fun agentLabel(agent: String) = if (agent == "claude") "claude code" else "opencode"
private fun agentName(agent: String) = if (agent == "claude") "Claude Code" else "OpenCode"

private fun linkLabel(link: LinkState, agent: String): String = when (link) {
    LinkState.Working -> "${agentLabel(agent)} is coding"
    LinkState.Idle -> "${agentLabel(agent)} is idle"
    LinkState.Done -> "task finished"
    LinkState.BuildError -> "build failed"
    LinkState.Offline -> "${agentLabel(agent)} offline"
}

private fun idleHint(link: LinkState, agent: String): String = when (link) {
    LinkState.Working, LinkState.Idle -> "Ask me anything about your project."
    LinkState.Done -> "${agentName(agent)} finished the task. Ask me what changed."
    LinkState.BuildError -> "The build failed. Ask me what went wrong."
    LinkState.Offline -> "Can’t reach ${agentName(agent)}. Check that it’s running on your computer."
}

private fun micLabel(phase: Phase, input: String): String = when (phase) {
    Phase.Idle -> if (input == "hold") "Hold to ask" else "Tap to ask"
    Phase.Listening -> when (input) {
        "hold" -> "Release to send"
        "handsfree" -> "Listening, sends on its own"
        else -> "Tap to send"
    }
    Phase.Thinking -> "Cancel question"
    Phase.Speaking, Phase.Review -> "Tap to stop"
}

private fun demoSessions(agent: String): List<SessionInfo> =
    if (agent == "claude") {
        listOf(
            SessionInfo("shop-api", "shop-api", "working"),
            SessionInfo("landing-page", "landing-page", "idle"),
            SessionInfo("mobile-app", "mobile-app", "working"),
        )
    } else {
        listOf(
            SessionInfo("e-commerce-app", "e-commerce-app", "working"),
            SessionInfo("docs-site", "docs-site", "idle"),
            SessionInfo("mobile-api", "mobile-api", "working"),
        )
    }

private fun parseSessions(arr: JSONArray?): List<SessionInfo> {
    if (arr == null) return emptyList()
    return List(arr.length()) { i ->
        val o = arr.getJSONObject(i)
        SessionInfo(
            id = o.optString("id"),
            name = o.optString("name").ifBlank { o.optString("id") },
            link = o.optString("link", "idle"),
        )
    }
}

/**
 * Parse a scan/deep-link payload into a backend [Connection]. Accepts both formats:
 * `voicebtw://connect?backend=…&token=…` (the backend's startup QR) and the web
 * prototype link `http://<host>:5173/?backend=…&token=…`. Pure string handling (JVM-testable).
 */
fun parseConnectLink(raw: String): Connection? {
    val q = raw.substringAfter("?", "")
    if (q.isBlank()) return null
    val params = q.split("&").mapNotNull { part ->
        val k = part.substringBefore("=")
        val v = part.substringAfter("=", "")
        if (k.isBlank()) null else k to try {
            URLDecoder.decode(v, "UTF-8")
        } catch (e: Exception) {
            v
        }
    }.toMap()
    val backend = params["backend"].orEmpty()
    val token = params["token"].orEmpty()
    return Connection(backend, token).takeIf { it.configured }
}

private enum class Sheet { History, Settings }

private data class Cur(val id: String?, val q: String, val a: String)

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun VoiceBtwApp(deepLink: Connection? = null) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val prefs = remember { Prefs(context) }

    var settings by remember { mutableStateOf(prefs.loadSettings()) }
    var connection by remember {
        mutableStateOf(deepLink?.takeIf { it.configured } ?: prefs.loadConnection())
    }
    val api = remember(connection) {
        if (connection.configured) VoiceBtwApi(connection.backend, connection.token) else null
    }
    LaunchedEffect(settings) { prefs.saveSettings(settings) }
    LaunchedEffect(connection) { prefs.saveConnection(connection) }

    val C = paletteFor(settings.theme, settings.agent)
    val agent = settings.agent

    var phase by remember { mutableStateOf(if (api == null) Phase.Speaking else Phase.Idle) }
    var link by remember { mutableStateOf(if (api == null) LinkState.Working else LinkState.Idle) }
    var cur by remember {
        mutableStateOf(if (api == null) Cur("0", DEMO[0].q, DEMO[0].a) else Cur(null, "", ""))
    }
    var draft by remember { mutableStateOf("") }
    var turn by remember { mutableIntStateOf(0) }
    var history by remember {
        mutableStateOf(
            prefs.loadHistory() ?: if (api == null) {
                listOf(HistoryItem("0", DEMO[0].q, DEMO[0].a)) + PAST
            } else {
                emptyList()
            }
        )
    }
    LaunchedEffect(history) { prefs.saveHistory(history) }
    var sheet by remember { mutableStateOf<Sheet?>(null) }
    var celebrate by remember { mutableStateOf(false) }
    var drowsy by remember { mutableStateOf(false) }
    var liveFinal by remember { mutableStateOf("") }
    var liveInterim by remember { mutableStateOf("") }
    var sim by remember { mutableStateOf(false) }
    var recognizer by remember { mutableStateOf<LiveRecognizer?>(null) }
    var liveSessions by remember { mutableStateOf<List<SessionInfo>?>(null) }
    var lastError by remember { mutableStateOf("") }
    var copied by remember { mutableStateOf(false) }
    var thinkSecs by remember { mutableIntStateOf(0) }
    var queuePos by remember { mutableIntStateOf(0) }
    var histQuery by remember { mutableStateOf("") }
    var showScanner by remember { mutableStateOf(false) }

    // Refs for callbacks created once (recognizer listener, SSE loop) — same trick as handlerRef in React.
    val phaseRef = remember { mutableStateOf(phase) }
    val finishRef = remember { mutableStateOf<() -> Unit>({}) }
    val handlerRef = remember { mutableStateOf<(ApiEvent) -> Unit>({}) }
    val reqId = remember { mutableStateOf<String?>(null) }
    val serverId = remember { mutableStateOf<String?>(null) }
    val qText = remember { mutableStateOf("") }
    val streamedText = remember { mutableStateOf("") }
    val spkToken = remember { mutableIntStateOf(0) }

    val speaker = remember { Speaker(context) }
    val beeper = remember { Beeper() }
    DisposableEffect(context) {
        onDispose {
            speaker.shutdown()
            beeper.release()
        }
    }

    val heard = DEMO[(turn + 1) % DEMO.size]
    val sessionList = liveSessions ?: demoSessions(agent)
    val session = sessionList.getOrNull(settings.session) ?: sessionList.firstOrNull()
    val mood = when {
        link == LinkState.Offline -> Mood.Offline
        link == LinkState.BuildError -> Mood.Worried
        celebrate -> Mood.Happy
        drowsy && phase == Phase.Idle -> Mood.Sleepy
        else -> Mood.None
    }
    val pandoState = when {
        link == LinkState.Offline -> "offline"
        phase != Phase.Idle -> phase.label
        else -> when (mood) {
            Mood.Offline -> "offline"
            Mood.Sleepy -> "dozing"
            Mood.Happy -> "celebrating"
            Mood.Worried -> "worried"
            Mood.None -> "waiting"
        }
    }
    val glowColor = when {
        link == LinkState.Offline -> C.error
        phase == Phase.Listening -> C.secondary
        link == LinkState.Done && phase == Phase.Idle -> C.success
        else -> C.primary
    }

    fun fb(long: Boolean, beeps: Int) {
        if (settings.haptics) {
            haptics.performHapticFeedback(if (long) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove)
        }
        if (settings.sound && beeps > 0) beeper.chime(List(beeps) { 0 })
    }

    fun say(text: String) {
        val id = ++spkToken.intValue
        speaker.speak(
            text,
            settings.speed,
            if (settings.voice == "bright") 1.25f else 0.95f,
            "u$id",
        ) {
            if (id == spkToken.intValue && phase == Phase.Speaking) phase = Phase.Idle
        }
    }

    fun hush() {
        spkToken.intValue++
        speaker.stop()
    }

    fun stopRec() {
        recognizer?.destroy()
        recognizer = null
    }

    fun beginListening() {
        hush()
        fb(false, 1)
        lastError = ""
        liveFinal = ""
        liveInterim = ""
        sim = false
        phase = Phase.Listening
        val rec = LiveRecognizer(
            context,
            onResult = { f, t ->
                if (f.isNotBlank()) {
                    liveFinal = if (liveFinal.isBlank()) f else "$liveFinal $f"
                    liveInterim = ""
                } else {
                    liveInterim = t
                }
            },
            onError = {
                stopRec()
                sim = true
            },
            onEnd = {
                if (phaseRef.value == Phase.Listening && settings.input == "handsfree") finishRef.value()
            },
        )
        recognizer = rec
        if (!rec.start()) {
            stopRec()
            sim = true
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            beginListening()
        } else if (api != null) {
            // No mic in live mode: go straight to typing (React does the same on finish with no text)
            draft = ""
            phase = Phase.Review
        } else {
            phase = Phase.Listening
            sim = true
        }
    }

    fun startListening() {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted && Speaker.available(context)) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        beginListening()
    }

    fun send(raw: String) {
        val text = raw.trim()
        qText.value = text
        queuePos = 0
        copied = false
        if (api != null) {
            val s = session
            if (text.isBlank() || s == null) {
                phase = Phase.Idle
                return
            }
            val requestId = UUID.randomUUID().toString()
            reqId.value = requestId
            serverId.value = null
            streamedText.value = ""
            lastError = ""
            cur = Cur(requestId, text, "")
            phase = Phase.Thinking
            scope.launch {
                try {
                    val r = api.btw(s.id, text, requestId)
                    serverId.value = r.id
                    queuePos = r.position
                } catch (e: Exception) {
                    lastError = (e as? ApiException)?.message ?: e.message ?: "Request failed"
                    phase = Phase.Idle
                }
            }
            return
        }
        cur = Cur(null, text.ifBlank { heard.q }, heard.a)
        turn++
        phase = Phase.Thinking
    }

    fun finishListening() {
        stopRec()
        fb(true, 1)
        var said = listOf(liveFinal, liveInterim).joinToString(" ").trim()
        if (said.isBlank() && api == null) said = heard.q
        if (settings.review || (api != null && said.isBlank())) {
            draft = said
            phase = Phase.Review
        } else {
            send(said)
        }
    }

    finishRef.value = { finishListening() }
    phaseRef.value = phase

    fun replay(item: HistoryItem) {
        sheet = null
        cur = Cur(item.id, item.q, item.a)
        phase = Phase.Speaking
        fb(false, 2)
        say(item.a)
    }

    fun replayCur() {
        if (cur.a.isNotBlank()) {
            phase = Phase.Speaking
            fb(false, 2)
            say(cur.a)
        }
    }

    fun copyAnswer() {
        try {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("Voice BTW answer", cur.a))
            copied = true
            scope.launch {
                delay(1600)
                copied = false
            }
        } catch (e: Exception) {
        }
    }

    fun switchSession(i: Int) {
        if (sessionList.indexOf(session) == i) return
        if (phase == Phase.Speaking || phase == Phase.Thinking) {
            hush()
            if (api != null && serverId.value != null) {
                val id = serverId.value!!
                scope.launch { try { api.cancel(id) } catch (e: Exception) {} }
            }
            reqId.value = null
            queuePos = 0
            phase = Phase.Idle
        }
        settings = settings.copy(session = i)
        sessionList.getOrNull(i)?.let { link = LinkState.fromString(it.link) }
        fb(false, 0)
    }

    fun askSuggestion(q: String) {
        fb(false, 1)
        if (settings.review) {
            draft = q
            phase = Phase.Review
        } else {
            send(q)
        }
    }

    fun openType() {
        fb(false, 1)
        draft = ""
        phase = Phase.Review
    }

    /** Save a backend connection (Settings save, QR scan, or deep link) and go live. */
    fun applyConnection(c: Connection) {
        val wasUnconnected = api == null
        connection = c
        prefs.saveConnection(c)
        if (wasUnconnected && c.configured) {
            cur = Cur(null, "", "")
            phase = Phase.Idle
            link = LinkState.Idle
        }
    }

    // ---- live event handler (reassigned every recomposition, like handlerRef in React) ----
    handlerRef.value = { ev: ApiEvent ->
        val d: JSONObject = ev.data
        when (ev.type) {
            "snapshot" -> {
                val sessions = parseSessions(d.optJSONArray("sessions"))
                liveSessions = sessions
                val s = sessions.getOrNull(settings.session) ?: sessions.firstOrNull()
                link = if (d.optString("backend") == "offline") LinkState.Offline
                else s?.let { LinkState.fromString(it.link) } ?: LinkState.Idle
            }
            "status" -> {
                val sid = d.optString("sessionId")
                val l = d.optString("link")
                liveSessions = liveSessions?.map { if (it.id == sid) it.copy(link = l) else it }
                if (session?.id == sid) link = LinkState.fromString(l)
            }
            else -> {
                val rid = d.optString("requestId")
                if (rid.isNotBlank() && rid == reqId.value) {
                    when (ev.type) {
                        "answer.queued" -> queuePos = d.optInt("position", 0)
                        "answer.start" -> queuePos = 0
                        "answer.delta" -> {
                            streamedText.value += d.optString("text")
                            cur = cur.copy(a = streamedText.value)
                            if (phase == Phase.Thinking) phase = Phase.Speaking
                        }
                        "answer.done" -> {
                            val t = d.optString("text")
                            streamedText.value = t
                            cur = cur.copy(a = t)
                            phase = Phase.Speaking
                            queuePos = 0
                            fb(false, 2)
                            history = listOf(
                                HistoryItem(
                                    d.optString("id").ifBlank { rid },
                                    qText.value,
                                    t,
                                    System.currentTimeMillis(),
                                )
                            ) + history
                            say(t)
                        }
                        "answer.error" -> {
                            queuePos = 0
                            lastError = d.optString("message").ifBlank { "The agent couldn’t answer." }
                            phase = Phase.Idle
                        }
                        "answer.cancelled" -> {
                            queuePos = 0
                            phase = Phase.Idle
                        }
                    }
                }
            }
        }
    }

    // ---- effects ----
    // Deep link / scan delivered while the app is already open (MainActivity.onNewIntent)
    LaunchedEffect(deepLink) {
        val c = deepLink?.takeIf { it.configured } ?: return@LaunchedEffect
        applyConnection(c)
    }

    LaunchedEffect(api) {
        val a = api ?: return@LaunchedEffect
        try {
            val h = a.health()
            val agentName = h.optString("agent")
            if (agentName == "claude" || agentName == "opencode") {
                settings = settings.copy(agent = agentName)
            }
        } catch (e: Exception) {
        }
        a.events(this, { ev -> handlerRef.value(ev) }) { state ->
            if (state == "closed") link = LinkState.Offline
        }
    }

    LaunchedEffect(phase) {
        if (phase != Phase.Thinking || api != null) return@LaunchedEffect
        delay(1600)
        if (phase == Phase.Thinking) {
            phase = Phase.Speaking
            fb(false, 2)
            history = listOf(HistoryItem(turn.toString(), cur.q, cur.a, System.currentTimeMillis())) + history
            say(cur.a)
        }
    }

    // Demo typing when there is no usable recognizer
    LaunchedEffect(phase, sim, api) {
        if (phase != Phase.Listening || !sim || api != null) return@LaunchedEffect
        val words = heard.q.split(" ")
        for (i in 1..words.size) {
            liveFinal = words.subList(0, i - 1).joinToString(" ")
            liveInterim = words[i - 1]
            delay(280)
        }
        liveFinal = heard.q
        liveInterim = ""
    }

    // Hands-free demo: send when the simulated speaker stops
    LaunchedEffect(phase, settings.input, sim, api) {
        if (phase != Phase.Listening || settings.input != "handsfree" || !sim || api != null) return@LaunchedEffect
        delay((heard.q.split(" ").size * 280 + 1300).toLong())
        finishRef.value()
    }

    LaunchedEffect(phase) {
        if (phase != Phase.Thinking) {
            thinkSecs = 0
            return@LaunchedEffect
        }
        val t0 = System.currentTimeMillis()
        thinkSecs = 0
        while (true) {
            delay(250)
            thinkSecs = ((System.currentTimeMillis() - t0) / 1000).toInt()
        }
    }

    LaunchedEffect(link) {
        if (link == LinkState.Done) {
            celebrate = true
            delay(3600)
            celebrate = false
        } else {
            celebrate = false
        }
        if (link == LinkState.Offline) {
            hush()
            stopRec()
            phase = Phase.Idle
        }
    }

    LaunchedEffect(phase, link) {
        drowsy = false
        if (phase != Phase.Idle || (link != LinkState.Working && link != LinkState.Idle)) return@LaunchedEffect
        delay(15000)
        drowsy = true
    }

    DisposableEffect(Unit) {
        onDispose {
            stopRec()
        }
    }

    BackHandler(enabled = sheet != null || phase == Phase.Speaking) {
        if (sheet != null) {
            sheet = null
            histQuery = ""
        } else if (phase == Phase.Speaking) {
            hush()
            phase = Phase.Idle
        }
    }

    fun onMicClick() {
        if (phase == Phase.Speaking || phase == Phase.Thinking) {
            hush()
            if (api != null && serverId.value != null) {
                val id = serverId.value!!
                scope.launch { try { api.cancel(id) } catch (e: Exception) {} }
            }
            reqId.value = null
            queuePos = 0
            phase = Phase.Idle
        } else if (settings.input != "hold") {
            if (phase == Phase.Idle) startListening()
            else if (phase == Phase.Listening) finishListening()
        }
    }

    val showQuestion = phase == Phase.Listening || phase == Phase.Thinking || phase == Phase.Speaking
    val tone = C.toneColor(link.tone)

    // Header dot pulse while the agent is working
    val dotTransition = rememberInfiniteTransition(label = "dot")
    val dotAlpha by dotTransition.animateFloat(
        initialValue = 0.35f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1100, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "dotAlpha",
    )
    // Glow pulse behind Pando
    val glowTransition = rememberInfiniteTransition(label = "glow")
    val glowScale by glowTransition.animateFloat(
        initialValue = 0.92f, targetValue = 1.05f,
        animationSpec = infiniteRepeatable(tween(1700, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "glowScale",
    )
    // Speaking progress shimmer
    val progTransition = rememberInfiniteTransition(label = "progress")
    val progX by progTransition.animateFloat(
        initialValue = -0.35f, targetValue = 1.05f,
        animationSpec = infiniteRepeatable(tween(1800), RepeatMode.Restart),
        label = "progX",
    )
    // Listening rings
    val ringTransition = rememberInfiniteTransition(label = "rings")
    val ringPhase by ringTransition.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1600), RepeatMode.Restart),
        label = "ringPhase",
    )

    // Box root so the QR scanner can overlay the main window (an Activity context
    // throughout — CameraX PreviewView dislikes Dialog wrapper contexts).
    Box(
        Modifier
            .fillMaxSize()
            .background(C.bg),
    ) {
    Column(
        Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 12.dp, bottom = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // ---------- Header ----------
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier
                    .weight(1f)
                    .clickable(enabled = api == null) {
                        val order = LinkState.entries
                        link = order[(order.indexOf(link) + 1) % order.size]
                    }
                    .semantics {
                        contentDescription = if (api != null) "Connection status" else "Demo: switch connection status"
                    }
                    .padding(vertical = 4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        Modifier
                            .size(9.dp)
                            .clip(CircleShape)
                            .background(if (link == LinkState.Working) tone.copy(alpha = dotAlpha) else tone),
                    )
                    ScrambleText(linkLabel(link, agent), color = tone, fontSize = 13.sp)
                }
                Text(
                    "${agentLabel(agent)} · ${session?.name ?: "no session"} · ${if (api != null) "live" else "demo"}",
                    color = C.muted,
                    fontFamily = MonoFont,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconTextBtn(C, "↺", "History") { sheet = Sheet.History }
                IconTextBtn(C, "⚙", "Settings") { sheet = Sheet.Settings }
            }
        }

        // ---------- Session switcher ----------
        if (sessionList.size > 1) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(top = 10.dp, bottom = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                sessionList.forEachIndexed { i, s ->
                    val active = sessionList.indexOf(session) == i
                    val sLink = LinkState.fromString(s.link)
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (active) C.element else Color.Transparent,
                        border = androidx.compose.foundation.BorderStroke(1.dp, if (active) C.primary else C.border),
                        modifier = Modifier
                            .height(36.dp)
                            .clickable { switchSession(i) }
                            .semantics { contentDescription = "Session ${s.name}, ${sLink.name.lowercase()}" },
                    ) {
                        Row(
                            Modifier.padding(horizontal = 13.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(C.toneColor(sLink.tone)),
                            )
                            Text(
                                s.name,
                                color = if (active) C.text else C.muted,
                                fontFamily = MonoFont,
                                fontSize = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }

        // ---------- Conversation ----------
        // Mascot/glow sized from the space actually available: a fixed 288dp mascot
        // plus a 360dp halo overflowed small screens (mascot ran off-screen).
        BoxWithConstraints(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .clipToBounds(),
        ) {
            val mascotHeight = (maxHeight - 320.dp).coerceIn(150.dp, 288.dp)
            val mascotWidth = mascotHeight * (230f / 288f)
            val glowSize = minOf(360.dp, mascotWidth * 1.5f, maxWidth)
            Column(
                Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
            Box(Modifier.fillMaxWidth().height(52.dp), contentAlignment = Alignment.CenterEnd) {
                if (showQuestion) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = C.element,
                        shadowElevation = 8.dp,
                        modifier = Modifier.fillMaxWidth(0.85f),
                    ) {
                        Row {
                            Box(Modifier.width(3.dp).fillMaxHeight().background(C.secondary))
                            Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                                if (phase == Phase.Listening) {
                                    LiveText(liveFinal, liveInterim, C)
                                } else {
                                    KineticText(
                                        text = cur.q,
                                        keyStr = cur.q,
                                        C = C,
                                        stepMs = 45,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 4.dp)) {
                Box(
                    Modifier
                        .size(glowSize)
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                colors = listOf(
                                    glowColor.copy(alpha = if (phase == Phase.Idle) 0.12f else 0.22f),
                                    Color.Transparent,
                                ),
                            )
                        ),
                ) {
                    // pulse the halo via alpha overlay of the same circle
                    Box(
                        Modifier
                            .matchParentSize()
                            .clip(CircleShape)
                            .background(glowColor.copy(alpha = 0.05f * glowScale)),
                    )
                }
                Mascot(phase = phase, mood = mood, rim = C.primary, width = mascotWidth, height = mascotHeight)
            }

            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "pando",
                    style = androidx.compose.ui.text.TextStyle(
                        brush = Brush.horizontalGradient(listOf(C.primary, C.secondary, C.primary)),
                        fontFamily = MonoFont,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                    ),
                )
                ScrambleText(pandoState, color = C.muted, fontSize = 13.sp)
            }

            Spacer(Modifier.height(12.dp))

            // Answer card
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = C.panel,
                shadowElevation = 8.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column {
                    if (phase == Phase.Speaking) {
                        androidx.compose.foundation.layout.BoxWithConstraints(
                            Modifier.fillMaxWidth().height(3.dp).background(C.element),
                        ) {
                            val trackW = maxWidth
                            Box(
                                Modifier
                                    .offset(x = trackW * progX)
                                    .width(trackW * 0.3f)
                                    .fillMaxHeight()
                                    .clip(RoundedCornerShape(2.dp))
                                    .background(C.primary),
                            )
                        }
                    }
                    Row {
                        Box(
                            Modifier
                                .width(3.dp)
                                .heightIn(min = 128.dp)
                                .background(C.primary),
                        )
                        Box(Modifier.weight(1f).padding(horizontal = 18.dp, vertical = 16.dp)) {
                            when (phase) {
                                Phase.Review -> {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("edit if needed, then send", color = C.muted, fontFamily = MonoFont, fontSize = 12.sp)
                                        OutlinedTextField(
                                            value = draft,
                                            onValueChange = { draft = it },
                                            placeholder = { Text("Ask about this project…", color = C.muted, fontFamily = MonoFont, fontSize = 15.sp) },
                                            textStyle = androidx.compose.ui.text.TextStyle(
                                                color = C.text,
                                                fontFamily = MonoFont,
                                                fontSize = 15.sp,
                                                lineHeight = 23.sp,
                                            ),
                                            colors = OutlinedTextFieldDefaults.colors(
                                                focusedBorderColor = Color.Transparent,
                                                unfocusedBorderColor = Color.Transparent,
                                                disabledBorderColor = Color.Transparent,
                                                focusedContainerColor = Color.Transparent,
                                                unfocusedContainerColor = Color.Transparent,
                                            ),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(min = 72.dp)
                                                .onPreviewKeyEvent { e ->
                                                    if (e.type == androidx.compose.ui.input.key.KeyEventType.KeyDown &&
                                                        e.key == Key.Enter && (e.isCtrlPressed || e.isMetaPressed)
                                                    ) {
                                                        fb(true, 1)
                                                        send(draft)
                                                        true
                                                    } else false
                                                },
                                        )
                                    }
                                }
                                Phase.Speaking -> {
                                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Column(
                                            Modifier
                                                .fillMaxWidth()
                                                .heightIn(max = 260.dp)
                                                .verticalScroll(rememberScrollState()),
                                        ) {
                                            KineticText(
                                                text = cur.a,
                                                keyStr = cur.id ?: cur.a,
                                                C = C,
                                                stepMs = if (api != null) 40 else 90,
                                                capMs = if (api != null) 500 else Int.MAX_VALUE,
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            GhostBtn(C, "Replay answer", onClick = { replayCur() }) {
                                                Text("↺", color = C.text, fontSize = 16.sp)
                                                Text("Replay", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                            }
                                            GhostBtn(C, "Copy answer", onClick = { copyAnswer() }) {
                                                Text(if (copied) "✓" else "⧉", color = C.text, fontSize = 15.sp)
                                                Text(if (copied) "Copied" else "Copy", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                            }
                                        }
                                    }
                                }
                                Phase.Thinking -> {
                                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        ShinyText("Asking ${agentName(agent)}…", color = C.muted, shine = C.text)
                                        Text(
                                            (if (queuePos > 0) "queued #${queuePos + 1} · " else "") + "${thinkSecs}s · tap the button to cancel",
                                            color = C.muted,
                                            fontFamily = MonoFont,
                                            fontSize = 12.sp,
                                        )
                                    }
                                }
                                Phase.Listening -> ShinyText("I’m listening…", color = C.muted, shine = C.text)
                                Phase.Idle -> {
                                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Text(
                                            lastError.ifBlank { idleHint(link, agent) },
                                            color = if (lastError.isNotBlank()) C.error else C.muted,
                                            fontFamily = MonoFont,
                                            fontSize = 15.sp,
                                            lineHeight = 23.sp,
                                        )
                                        if (lastError.isNotBlank() && cur.q.isNotBlank()) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                GhostBtn(C, "Try again", onClick = { lastError = ""; send(cur.q) }) {
                                                    Text("↺", color = C.text, fontSize = 16.sp)
                                                    Text("Try again", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                                }
                                                GhostBtn(C, "Dismiss error", onClick = { lastError = "" }) {
                                                    Text("Dismiss", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                                }
                                            }
                                        }
                                        if (lastError.isBlank() && link != LinkState.Offline) {
                                            androidx.compose.foundation.layout.FlowRow(
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                SUGGESTIONS.forEach { q ->
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = Color.Transparent,
                                                        border = androidx.compose.foundation.BorderStroke(1.dp, C.border),
                                                        modifier = Modifier
                                                            .height(38.dp)
                                                            .clickable { askSuggestion(q) }
                                                            .semantics { contentDescription = q },
                                                    ) {
                                                        Box(Modifier.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                                                            Text(q, color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                                        }
                                                    }
                                                }
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = Color.Transparent,
                                                    border = androidx.compose.foundation.BorderStroke(1.dp, C.border),
                                                    modifier = Modifier
                                                        .height(38.dp)
                                                        .clickable { openType() }
                                                        .semantics { contentDescription = "Type a question instead" },
                                                ) {
                                                    Row(
                                                        Modifier.padding(horizontal = 14.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                                                    ) {
                                                        Text("⌨", color = C.muted, fontSize = 15.sp)
                                                        Text("Type instead", color = C.muted, fontFamily = MonoFont, fontSize = 13.sp)
                                                    }
                                                }
                                            }
                                        }
                                        if (lastError.isBlank() && cur.a.isNotBlank()) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                GhostBtn(C, "Replay last answer", onClick = { replayCur() }) {
                                                    Text("↺", color = C.text, fontSize = 16.sp)
                                                    Text("Replay answer", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                                }
                                                GhostBtn(C, "Copy last answer", onClick = { copyAnswer() }) {
                                                    Text(if (copied) "✓" else "⧉", color = C.text, fontSize = 15.sp)
                                                    Text(if (copied) "Copied" else "Copy", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            }
        }

        // ---------- Voice control ----------
        Box(Modifier.fillMaxWidth().height(40.dp), contentAlignment = Alignment.Center) {
            if ((phase == Phase.Speaking || phase == Phase.Listening) && link != LinkState.Offline) {
                Wave(C.primary)
            }
        }
        when {
            link == LinkState.Offline -> {
                Box(Modifier.fillMaxWidth().height(88.dp), contentAlignment = Alignment.Center) {
                    KeyButton(C, "Reconnect to ${agentName(agent)}", onClick = {
                        if (api == null) link = LinkState.Working else link = LinkState.Idle
                    }, width = 220.dp) {
                        Text("Reconnect", color = C.onKey, fontFamily = MonoFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                    }
                }
            }
            phase == Phase.Review -> {
                Row(
                    Modifier.fillMaxWidth().height(88.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    KeyButton(C, "Cancel", onClick = { phase = Phase.Idle }, kind = "neutral", width = 130.dp) {
                        Text("Cancel", color = C.text, fontFamily = MonoFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                    }
                    KeyButton(C, "Send question", onClick = {
                        fb(true, 1)
                        send(draft)
                    }, width = 130.dp) {
                        Text("Send", color = C.onKey, fontFamily = MonoFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                    }
                }
            }
            else -> {
                Box(Modifier.size(88.dp), contentAlignment = Alignment.Center) {
                    if (phase == Phase.Listening) {
                        listOf(0f, 0.5f).forEach { offset ->
                            val p = (ringPhase + offset) % 1f
                            Box(
                                Modifier
                                    .size((88f + 90f * p).dp)
                                    .clip(CircleShape)
                                    .border(2.dp, C.secondary.copy(alpha = 0.7f * (1f - p)), CircleShape),
                            )
                        }
                    }
                    KeyButton(
                        C,
                        label = micLabel(phase, settings.input),
                        onClick = { onMicClick() },
                        onDown = { if (settings.input == "hold" && phase == Phase.Idle) startListening() },
                        onUp = { if (settings.input == "hold" && phase == Phase.Listening) finishListening() },
                        kind = if (phase == Phase.Listening) "secondary" else "primary",
                        round = true,
                        width = 88.dp,
                        height = 88.dp,
                    ) {
                        when (phase) {
                            Phase.Thinking -> SpinnerGlyph(C.onKey, 34.dp)
                            Phase.Speaking -> StopGlyph(C.onKey, 34.dp)
                            else -> MicGlyph(C.onKey, 38.dp)
                        }
                    }
                }
            }
        }

        Text(
            when {
                link == LinkState.Offline -> "${agentName(agent)} isn’t reachable"
                phase == Phase.Review -> "Check the text first"
                else -> micLabel(phase, settings.input)
            },
            color = C.muted,
            fontFamily = MonoFont,
            fontSize = 14.sp,
            modifier = Modifier.padding(top = 18.dp),
        )

        // ---------- Sheets ----------
        val currentSheet = sheet
        if (currentSheet != null) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = {
                    sheet = null
                    if (currentSheet == Sheet.History) histQuery = ""
                },
                sheetState = sheetState,
                containerColor = C.panel,
                contentColor = C.text,
                dragHandle = {
                    Box(
                        Modifier
                            .padding(vertical = 10.dp)
                            .size(width = 36.dp, height = 4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(C.border),
                    )
                },
            ) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 28.dp),
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            if (currentSheet == Sheet.History) "History" else "Settings",
                            color = C.text,
                            fontFamily = MonoFont,
                            fontWeight = FontWeight.Bold,
                            fontSize = 18.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            "close",
                            color = C.muted,
                            fontFamily = MonoFont,
                            fontSize = 14.sp,
                            modifier = Modifier
                                .clickable {
                                    sheet = null
                                    if (currentSheet == Sheet.History) histQuery = ""
                                }
                                .padding(12.dp)
                                .semantics { contentDescription = "Close" },
                        )
                    }
                    if (currentSheet == Sheet.History) {
                        HistoryContent(
                            C = C,
                            history = history,
                            query = histQuery,
                            onQuery = { histQuery = it },
                            onClear = {
                                history = emptyList()
                                histQuery = ""
                            },
                            onReplay = { replay(it) },
                        )
                    } else {
                        SettingsContent(
                            C = C,
                            settings = settings,
                            apiConnected = api != null,
                            sessionList = sessionList,
                            activeSessionIndex = sessionList.indexOf(session),
                            connection = connection,
                            onSettings = { settings = it },
                            onSwitchSession = { switchSession(it) },
                            onSaveConnection = { c ->
                                applyConnection(c)
                                sheet = null
                            },
                            onScanQr = { showScanner = true },
                            onPreviewVoice = {
                                hush()
                                speaker.speak(
                                    "Hi, I’m Pando. I’ll read the agent’s answers aloud like this.",
                                    settings.speed,
                                    if (settings.voice == "bright") 1.25f else 0.95f,
                                    "preview",
                                ) {}
                            },
                        )
                    }
                }
            }
        }

    }
    // In-app QR scanner overlay: scan the backend's startup QR to connect (→ OpenCode)
    if (showScanner) {
        QrScannerDialog(
            onClose = { showScanner = false },
            onCode = { raw ->
                showScanner = false
                val c = parseConnectLink(raw)
                if (c != null) {
                    applyConnection(c)
                    sheet = null
                } else {
                    sheet = null
                    lastError = "That QR code isn’t a Voice BTW code."
                }
            },
        )
    }
    }
}

@Composable
private fun IconTextBtn(C: Palette, glyph: String, label: String, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = Color.Transparent,
        border = androidx.compose.foundation.BorderStroke(1.dp, C.border),
        modifier = Modifier
            .size(44.dp)
            .clickable { onClick() }
            .semantics { contentDescription = label },
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(glyph, color = C.text, fontSize = 20.sp)
        }
    }
}

@Composable
private fun HistoryContent(
    C: Palette,
    history: List<HistoryItem>,
    query: String,
    onQuery: (String) -> Unit,
    onClear: () -> Unit,
    onReplay: (HistoryItem) -> Unit,
) {
    val timeFmt = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }
    val filtered = history.filter {
        query.isBlank() || "${it.q} ${it.a}".lowercase().contains(query.lowercase())
    }
    if (history.isNotEmpty()) {
        Row(
            Modifier.fillMaxWidth().padding(bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = onQuery,
                placeholder = { Text("Search questions and answers…", color = C.muted, fontFamily = MonoFont, fontSize = 14.sp) },
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = C.text, fontFamily = MonoFont, fontSize = 14.sp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = C.border,
                    unfocusedBorderColor = C.border,
                    focusedContainerColor = C.bg,
                    unfocusedContainerColor = C.bg,
                ),
                modifier = Modifier.weight(1f).height(48.dp),
            )
            GhostBtn(C, "Clear history", onClick = { onClear() }) {
                Text("Clear all", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
            }
        }
    }
    if (history.isEmpty()) {
        Text("No questions yet.", color = C.muted, fontFamily = MonoFont, fontSize = 14.sp, modifier = Modifier.padding(vertical = 12.dp))
    } else if (filtered.isEmpty()) {
        Text("Nothing matches “$query”.", color = C.muted, fontFamily = MonoFont, fontSize = 14.sp, modifier = Modifier.padding(vertical = 12.dp))
    }
    filtered.forEach { item ->
        Column(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
            HorizontalDivider(color = C.border)
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.Top) {
                Box(Modifier.width(3.dp).height(20.dp).background(C.secondary))
                Spacer(Modifier.width(10.dp))
                Text(item.q, color = C.text, fontFamily = MonoFont, fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                if (item.ts > 0) {
                    Text(timeFmt.format(Date(item.ts)), color = C.muted, fontFamily = MonoFont, fontSize = 11.sp)
                }
            }
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.Top) {
                Box(Modifier.weight(1f)) { InlineText(item.a, C) }
                Spacer(Modifier.width(10.dp))
                IconTextBtn(C, "↺", "Replay answer") { onReplay(item) }
            }
        }
    }
}

@Composable
private fun SettingsContent(
    C: Palette,
    settings: Settings,
    apiConnected: Boolean,
    sessionList: List<SessionInfo>,
    activeSessionIndex: Int,
    connection: Connection,
    onSettings: (Settings) -> Unit,
    onSwitchSession: (Int) -> Unit,
    onSaveConnection: (Connection) -> Unit,
    onScanQr: () -> Unit,
    onPreviewVoice: () -> Unit,
) {
    var backendText by remember(connection) { mutableStateOf(connection.backend) }
    var tokenText by remember(connection) { mutableStateOf(connection.token) }

    @Composable
    fun Sec(title: String, content: @Composable () -> Unit) {
        Spacer(Modifier.height(16.dp))
        Text(title, color = C.muted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 8.dp))
        content()
    }

    // Horizontal wordmark on a dark strip (its light text assumes a dark background,
    // so it stays readable in the light theme too)
    Box(Modifier.fillMaxWidth().padding(bottom = 4.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFF0F0D0B))
                .padding(horizontal = 18.dp, vertical = 12.dp),
        ) {
            Image(
                painter = painterResource(R.drawable.voice_btw_logo_horizontal),
                contentDescription = "Voice BTW",
                modifier = Modifier.width(220.dp),
            )
        }
    }

    Sec("Coding agent") {
        if (apiConnected) {
            Text(
                "Connected to ${agentName(settings.agent)} through the Voice BTW backend on your computer.",
                color = C.muted, fontFamily = MonoFont, fontSize = 13.sp, lineHeight = 20.sp,
            )
        } else {
            Seg(
                C,
                value = settings.agent,
                options = listOf("opencode" to "OpenCode", "claude" to "Claude Code"),
                onChange = { onSettings(settings.copy(agent = it, session = 0)) },
            )
        }
        if (settings.agent == "claude") {
            Text(
                "Claude Code’s /btw answers from the current conversation only: no tools, no follow-ups, nothing saved to its history.",
                color = C.muted, fontFamily = MonoFont, fontSize = 13.sp, lineHeight = 20.sp,
                modifier = Modifier.padding(top = 8.dp),
            )
        }
    }

    Sec("Backend connection") {
        Text(
            if (apiConnected) "Connected to ${connection.backend.ifBlank { "backend" }}."
            else "Demo mode. Enter your computer’s backend address and token (printed when the backend starts), then tap Connect.",
            color = C.muted, fontFamily = MonoFont, fontSize = 13.sp, lineHeight = 20.sp,
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = backendText,
            onValueChange = { backendText = it },
            label = { Text("Backend URL", color = C.muted, fontFamily = MonoFont) },
            placeholder = { Text("http://192.168.1.9:7777", color = C.muted, fontFamily = MonoFont, fontSize = 13.sp) },
            singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(color = C.text, fontFamily = MonoFont, fontSize = 14.sp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = C.primary,
                unfocusedBorderColor = C.border,
                focusedLabelColor = C.link,
                unfocusedLabelColor = C.muted,
                focusedContainerColor = C.bg,
                unfocusedContainerColor = C.bg,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = tokenText,
            onValueChange = { tokenText = it },
            label = { Text("Token", color = C.muted, fontFamily = MonoFont) },
            singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(color = C.text, fontFamily = MonoFont, fontSize = 14.sp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = C.primary,
                unfocusedBorderColor = C.border,
                focusedLabelColor = C.link,
                unfocusedLabelColor = C.muted,
                focusedContainerColor = C.bg,
                unfocusedContainerColor = C.bg,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(10.dp))
        Button(onClick = { onSaveConnection(Connection(backendText.trim(), tokenText.trim())) }) {
            Text(if (apiConnected) "Reconnect" else "Connect", fontFamily = MonoFont)
        }
        Spacer(Modifier.height(10.dp))
        GhostBtn(C, "Scan QR code", onClick = { onScanQr() }) {
            Text("▦", color = C.text, fontSize = 16.sp)
            Text("Scan QR code", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
        }
        Spacer(Modifier.height(6.dp))
        Text(
            "Tip: the backend prints a QR code at startup — scan it here (or open a voicebtw://connect?backend=…&token=… link) and the app connects automatically.",
            color = C.muted, fontFamily = MonoFont, fontSize = 12.sp, lineHeight = 18.sp,
        )
    }

    Sec("Session") {
        if (sessionList.isEmpty()) {
            Text("No sessions found. Open one in ${agentName(settings.agent)} first.", color = C.muted, fontFamily = MonoFont, fontSize = 13.sp)
        }
        sessionList.forEachIndexed { i, s ->
            val active = activeSessionIndex == i
            val sLink = LinkState.fromString(s.link)
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clickable { onSwitchSession(i) }
                    .semantics { contentDescription = "Session ${s.name}" },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    if (active) "●" else "○",
                    color = if (active) C.primary else C.muted,
                    fontFamily = MonoFont,
                    fontSize = 15.sp,
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    s.name,
                    color = C.text,
                    fontFamily = MonoFont,
                    fontWeight = FontWeight.Medium,
                    fontSize = 15.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Box(Modifier.size(8.dp).clip(CircleShape).background(C.toneColor(sLink.tone)))
                Spacer(Modifier.width(6.dp))
                Text(sLink.name.lowercase(), color = C.muted, fontFamily = MonoFont, fontSize = 13.sp)
            }
        }
    }

    Sec("Speaking speed") {
        Seg(
            C,
            value = settings.speed.toString(),
            options = listOf("0.8" to "0.8x", "1.0" to "1x", "1.25" to "1.25x", "1.5" to "1.5x"),
            onChange = { onSettings(settings.copy(speed = it.toFloat())) },
        )
    }

    Sec("Voice") {
        Seg(
            C,
            value = settings.voice,
            options = listOf("warm" to "Warm", "bright" to "Bright"),
            onChange = { onSettings(settings.copy(voice = it)) },
        )
        Spacer(Modifier.height(10.dp))
        GhostBtn(C, "Preview voice", onClick = { onPreviewVoice() }) {
            Text("▶", color = C.text, fontSize = 13.sp)
            Text("Preview voice", color = C.text, fontFamily = MonoFont, fontSize = 13.sp)
        }
    }

    Sec("Asking") {
        Seg(
            C,
            value = settings.input,
            options = listOf("tap" to "Tap", "hold" to "Hold", "handsfree" to "Hands-free"),
            onChange = { onSettings(settings.copy(input = it)) },
        )
    }

    Sec("Theme") {
        Seg(
            C,
            value = settings.theme,
            options = listOf("dark" to "Dark", "light" to "Light"),
            onChange = { onSettings(settings.copy(theme = it)) },
        )
    }

    Spacer(Modifier.height(12.dp))
    ToggleRow(C, "Review before sending", settings.review) { onSettings(settings.copy(review = it)) }
    ToggleRow(C, "Sounds", settings.sound) { onSettings(settings.copy(sound = it)) }
    ToggleRow(C, "Haptics", settings.haptics) { onSettings(settings.copy(haptics = it)) }
}
