package com.voicebtw.app

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** Voice-turn phase — mirrors the React `phase` state. */
enum class Phase(val label: String) {
    Idle("waiting"), Listening("listening"), Review("reviewing"),
    Thinking("thinking"), Speaking("speaking")
}

/** Pando's derived mood — mirrors the React `mood` state. */
enum class Mood { None, Happy, Worried, Sleepy, Offline }

/** Per-session link state — mirrors the React `link` state / docs/API.md. */
enum class LinkState(val label: String, val tone: String) {
    Working("working", "success"),
    Idle("idle", "muted"),
    Done("done", "success"),
    BuildError("buildError", "error"),
    Offline("offline", "muted");

    companion object {
        fun fromString(s: String): LinkState = entries.firstOrNull { it.name.equals(s, ignoreCase = true) } ?: Idle
    }
}

private fun starPath(cx: Float, cy: Float, r: Float): Path = Path().apply {
    moveTo(cx, cy - r)
    quadraticBezierTo(cx, cy, cx + r, cy)
    quadraticBezierTo(cx, cy, cx, cy + r)
    quadraticBezierTo(cx, cy, cx - r, cy)
    quadraticBezierTo(cx, cy, cx, cy - r)
    close()
}

/**
 * Pando, redrawn in Compose Canvas (the React version is a layered SVG).
 * Same design space (240×300), same poses/moods: gold leopard body, panda face,
 * teal headset, state-driven eyes/mouth/reactions, bob/blink/talk animation.
 */
@Composable
fun Mascot(
    phase: Phase,
    mood: Mood,
    rim: Color,
    modifier: Modifier = Modifier,
    width: Dp = 230.dp,
    height: Dp = 288.dp,
) {
    val effectivePhase = if (phase == Phase.Review) Phase.Idle else phase
    val listening = effectivePhase == Phase.Listening
    val thinking = effectivePhase == Phase.Thinking
    val speaking = effectivePhase == Phase.Speaking
    val offline = mood == Mood.Offline
    val sleepy = mood == Mood.Sleepy
    val worried = mood == Mood.Worried
    val happy = mood == Mood.Happy

    val eyes = when {
        happy -> "happy"
        offline || sleepy -> "closed"
        else -> "open"
    }
    val mouth = when {
        offline -> "frown"
        speaking -> "talk"
        happy -> "big"
        worried -> "wavy"
        sleepy || thinking -> "o"
        else -> "smile"
    }
    val eyeR = if (listening) 10.5f else 9f
    val pupilX = if (thinking) 3f else 0f
    val pupilY = if (thinking) -6f else 0f
    val earLift = when {
        listening -> -6f
        offline -> 6f
        sleepy -> 4f
        else -> 0f
    }
    val poseTarget = when {
        offline -> -3f
        sleepy -> 5f
        worried -> -3f
        effectivePhase == Phase.Listening -> 7f
        effectivePhase == Phase.Thinking -> -6f
        else -> 0f
    }
    val pose by animateFloatAsState(
        targetValue = poseTarget,
        animationSpec = spring(dampingRatio = 0.6f, stiffness = 180f),
        label = "pose",
    )

    var blink by remember { mutableStateOf(false) }
    LaunchedEffect(eyes) {
        if (eyes != "open") return@LaunchedEffect
        while (true) {
            delay(4500)
            blink = true
            delay(150)
            blink = false
        }
    }

    val t = rememberInfiniteTransition(label = "pando")
    val sway by t.animateFloat(
        initialValue = -10f, targetValue = 10f,
        animationSpec = infiniteRepeatable(tween(3500, easing = androidx.compose.animation.core.FastOutSlowInEasing), RepeatMode.Reverse),
        label = "sway",
    )
    val bob by t.animateFloat(
        initialValue = 0f, targetValue = -6f,
        animationSpec = infiniteRepeatable(tween(1600, easing = androidx.compose.animation.core.FastOutSlowInEasing), RepeatMode.Reverse),
        label = "bob",
    )
    val talkScale by t.animateFloat(
        initialValue = 0.5f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(380), RepeatMode.Reverse),
        label = "talk",
    )
    val armL by t.animateFloat(
        initialValue = 0f, targetValue = 10f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "armL",
    )
    val armR by t.animateFloat(
        initialValue = 0f, targetValue = -18f,
        animationSpec = infiniteRepeatable(tween(760), RepeatMode.Reverse),
        label = "armR",
    )
    val spark by t.animateFloat(
        initialValue = 0.4f, targetValue = 1.15f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "spark",
    )
    val drip by t.animateFloat(
        initialValue = 0f, targetValue = 10f,
        animationSpec = infiniteRepeatable(tween(1400), RepeatMode.Restart),
        label = "drip",
    )
    val zPhase by t.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(2400), RepeatMode.Restart),
        label = "zzz",
    )
    val micPulse by t.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(700), RepeatMode.Reverse),
        label = "micPulse",
    )

    val goldBrush = Brush.radialGradient(
        colors = listOf(MascotColors.goldLight, MascotColors.gold, MascotColors.goldDark),
        center = Offset(91f, 72f), radius = 210f,
    )
    val muzzleBrush = Brush.radialGradient(
        colors = listOf(Color.White, MascotColors.muzzleMid, MascotColors.muzzleDark),
        center = Offset(101f, 134f), radius = 130f,
    )
    val inkBrush = Brush.radialGradient(
        colors = listOf(MascotColors.inkLight, MascotColors.ink, MascotColors.inkDark),
        center = Offset(101f, 92f), radius = 90f,
    )
    val tealBrush = Brush.verticalGradient(listOf(MascotColors.tealLight, MascotColors.teal, MascotColors.tealDark))

    Box(
        modifier.size(width, height).graphicsLayer {
            rotationY = sway
            cameraDistance = 12f * density
        },
    ) {
        Canvas(Modifier.size(width, height)) {
            val sx = size.width / 240f
            val sy = size.height / 300f
            withTransform({ scale(sx, sy) }) {
                // pedestal (static)
                drawOval(Color.Black.copy(alpha = 0.55f), topLeft = Offset(16f, 280f), size = Size(208f, 20f))
                drawOval(Color(0xFF161616), topLeft = Offset(20f, 269f), size = Size(200f, 28f))
                drawOval(rim, topLeft = Offset(20f, 269f), size = Size(200f, 28f), style = Stroke(2f))
                drawOval(Color.Black.copy(alpha = 0.5f), topLeft = Offset(38f, 273f), size = Size(164f, 16f))

                withTransform({ translate(0f, bob) }) {
                    // body
                    val torso = Path().apply {
                        moveTo(40f, 274f)
                        quadraticBezierTo(46f, 210f, 120f, 206f)
                        quadraticBezierTo(194f, 210f, 200f, 274f)
                        quadraticBezierTo(120f, 292f, 40f, 274f)
                        close()
                    }
                    drawPath(torso, goldBrush)
                    drawPath(torso, Color.Black.copy(alpha = 0.18f))
                    drawOval(muzzleBrush, topLeft = Offset(84f, 224f), size = Size(72f, 56f))
                    withTransform({ rotate(if (speaking) armL else 0f, Offset(62f, 220f)) }) {
                        drawOval(inkBrush, topLeft = Offset(30f, 212f), size = Size(40f, 68f))
                    }
                    withTransform({ rotate(if (speaking) armR else 0f, Offset(178f, 220f)) }) {
                        drawOval(inkBrush, topLeft = Offset(170f, 212f), size = Size(40f, 68f))
                    }
                    drawOval(Color.Black.copy(alpha = 0.28f), topLeft = Offset(54f, 197f), size = Size(132f, 24f))

                    // head group (pose tilt)
                    withTransform({ rotate(pose, Offset(120f, 210f)) }) {
                        // ears
                        withTransform({ translate(0f, earLift) }) {
                            drawCircle(inkBrush, 32f, Offset(58f, 52f))
                            drawCircle(MascotColors.earRim, 32f, Offset(58f, 52f), style = Stroke(3f))
                            drawCircle(Color(0xFFE0A233), 15f, Offset(58f, 52f))
                            drawOval(Color.White.copy(alpha = 0.3f), topLeft = Offset(47f, 42.5f), size = Size(12f, 7f))
                            drawCircle(inkBrush, 32f, Offset(182f, 52f))
                            drawCircle(MascotColors.earRim, 32f, Offset(182f, 52f), style = Stroke(3f))
                            drawCircle(Color(0xFFE0A233), 15f, Offset(182f, 52f))
                            drawOval(Color.White.copy(alpha = 0.3f), topLeft = Offset(171f, 42.5f), size = Size(12f, 7f))
                        }

                        // head + muzzle
                        drawOval(goldBrush, topLeft = Offset(20f, 40f), size = Size(200f, 176f))
                        drawOval(muzzleBrush, topLeft = Offset(50f, 98f), size = Size(140f, 108f))
                        withTransform({ rotate(-18f, Offset(92f, 52f)) }) {
                            drawOval(Color.White.copy(alpha = 0.24f), topLeft = Offset(56f, 39f), size = Size(72f, 26f))
                        }
                        drawPath(
                            Path().apply {
                                moveTo(214f, 100f)
                                quadraticBezierTo(227f, 140f, 200f, 186f)
                            },
                            Color.White.copy(alpha = 0.18f),
                            style = Stroke(4f, cap = StrokeCap.Round),
                        )

                        // panda eye patches
                        withTransform({ rotate(20f, Offset(84f, 122f)) }) {
                            drawOval(inkBrush, topLeft = Offset(62f, 94f), size = Size(44f, 56f))
                        }
                        withTransform({ rotate(-20f, Offset(156f, 122f)) }) {
                            drawOval(inkBrush, topLeft = Offset(134f, 94f), size = Size(44f, 56f))
                        }

                        // eyes
                        when {
                            eyes == "open" && !blink -> {
                                drawCircle(MascotColors.cream, eyeR, Offset(86f, 119f))
                                drawCircle(MascotColors.cream, eyeR, Offset(154f, 119f))
                                withTransform({ translate(pupilX, pupilY) }) {
                                    drawCircle(MascotColors.ink, 5.5f, Offset(88f, 120f))
                                    drawCircle(Color.White, 2.4f, Offset(90f, 117.5f))
                                    drawCircle(Color.White.copy(alpha = 0.7f), 1.1f, Offset(86f, 122.5f))
                                    drawCircle(MascotColors.ink, 5.5f, Offset(152f, 120f))
                                    drawCircle(Color.White, 2.4f, Offset(154f, 117.5f))
                                    drawCircle(Color.White.copy(alpha = 0.7f), 1.1f, Offset(150f, 122.5f))
                                }
                            }
                            eyes == "happy" -> {
                                val arcL = Path().apply {
                                    moveTo(74f, 122f); quadraticBezierTo(86f, 108f, 98f, 122f)
                                }
                                val arcR = Path().apply {
                                    moveTo(142f, 122f); quadraticBezierTo(154f, 108f, 166f, 122f)
                                }
                                drawPath(arcL, MascotColors.cream, style = Stroke(5f, cap = StrokeCap.Round))
                                drawPath(arcR, MascotColors.cream, style = Stroke(5f, cap = StrokeCap.Round))
                            }
                            else -> {
                                val arcL = Path().apply {
                                    moveTo(76f, 120f); quadraticBezierTo(86f, 127f, 96f, 120f)
                                }
                                val arcR = Path().apply {
                                    moveTo(144f, 120f); quadraticBezierTo(154f, 127f, 164f, 120f)
                                }
                                drawPath(arcL, MascotColors.cream, style = Stroke(4.5f, cap = StrokeCap.Round))
                                drawPath(arcR, MascotColors.cream, style = Stroke(4.5f, cap = StrokeCap.Round))
                            }
                        }
                        if (worried) {
                            drawLine(MascotColors.ink, Offset(62f, 92f), Offset(96f, 80f), 4.5f, StrokeCap.Round)
                            drawLine(MascotColors.ink, Offset(144f, 80f), Offset(178f, 92f), 4.5f, StrokeCap.Round)
                        }

                        // cheeks + nose
                        drawOval(MascotColors.pink.copy(alpha = 0.4f), topLeft = Offset(53f, 155f), size = Size(22f, 14f))
                        drawOval(MascotColors.pink.copy(alpha = 0.4f), topLeft = Offset(165f, 155f), size = Size(22f, 14f))
                        val nose = Path().apply {
                            moveTo(107f, 148f)
                            quadraticBezierTo(120f, 139f, 133f, 148f)
                            quadraticBezierTo(127f, 161f, 120f, 161f)
                            quadraticBezierTo(113f, 161f, 107f, 148f)
                            close()
                        }
                        drawPath(nose, inkBrush)
                        drawOval(Color.White.copy(alpha = 0.55f), topLeft = Offset(109f, 143.8f), size = Size(10f, 4.4f))
                        drawLine(MascotColors.ink, Offset(120f, 161f), Offset(120f, 171f), 4f, StrokeCap.Round)

                        // mouth
                        when (mouth) {
                            "talk" -> withTransform({ scale(1f, talkScale, Offset(120f, 172f)) }) {
                                val m = Path().apply {
                                    moveTo(102f, 172f)
                                    quadraticBezierTo(120f, 208f, 138f, 172f)
                                    quadraticBezierTo(120f, 179f, 102f, 172f)
                                    close()
                                }
                                drawPath(m, MascotColors.ink)
                                drawOval(MascotColors.pink, topLeft = Offset(109f, 184f), size = Size(22f, 12f))
                            }
                            "o" -> drawOval(MascotColors.ink, topLeft = Offset(115f, 171.5f), size = Size(10f, 13f))
                            "big" -> {
                                val m = Path().apply {
                                    moveTo(100f, 172f)
                                    quadraticBezierTo(120f, 206f, 140f, 172f)
                                    close()
                                }
                                drawPath(m, MascotColors.ink)
                                drawOval(MascotColors.pink, topLeft = Offset(110f, 186f), size = Size(20f, 10f))
                            }
                            "wavy" -> {
                                val m = Path().apply {
                                    moveTo(104f, 182f)
                                    quadraticBezierTo(112f, 174f, 120f, 182f)
                                    quadraticBezierTo(128f, 190f, 136f, 182f)
                                }
                                drawPath(m, MascotColors.ink, style = Stroke(4f, cap = StrokeCap.Round))
                            }
                            "frown" -> {
                                val m = Path().apply {
                                    moveTo(104f, 184f)
                                    quadraticBezierTo(120f, 170f, 136f, 184f)
                                }
                                drawPath(m, MascotColors.ink, style = Stroke(4f, cap = StrokeCap.Round))
                            }
                            else -> {
                                val m = Path().apply {
                                    moveTo(102f, 173f)
                                    quadraticBezierTo(120f, 190f, 138f, 173f)
                                }
                                drawPath(m, MascotColors.ink, style = Stroke(4f, cap = StrokeCap.Round))
                            }
                        }

                        // reactions
                        if (happy) {
                            val stars = listOf(Triple(28f, 70f, 9f), Triple(212f, 64f, 11f), Triple(120f, 16f, 8f))
                            stars.forEachIndexed { i, (x, y, r) ->
                                val s = if (i == 0) spark else 1.15f - (spark - 0.4f) * 0.5f
                                withTransform({ scale(s, s, Offset(x, y)) }) {
                                    drawPath(starPath(x, y, r), Color(0xFFFFC83D))
                                }
                            }
                        }
                        if (worried) {
                            val drop = Path().apply {
                                moveTo(196f, 84f + drip)
                                quadraticBezierTo(204f, 98f + drip, 196f, 104f + drip)
                                quadraticBezierTo(188f, 98f + drip, 196f, 84f + drip)
                                close()
                            }
                            drawPath(drop, Color(0xFF8EC5FF))
                        }
                        if (sleepy) {
                            val paint = android.graphics.Paint().apply {
                                isAntiAlias = true
                                typeface = android.graphics.Typeface.MONOSPACE
                                setARGB(255, 142, 197, 255)
                                textSize = 20f
                                textAlign = android.graphics.Paint.Align.CENTER
                            }
                            val y1 = 70f - 20f * zPhase
                            val y2 = 50f - 20f * ((zPhase + 0.5f) % 1f)
                            drawContext.canvas.nativeCanvas.drawText("z", 176f, y1, paint)
                            paint.textSize = 14f
                            drawContext.canvas.nativeCanvas.drawText("z", 194f, y2, paint)
                        }

                        // headset
                        drawPath(
                            Path().apply {
                                moveTo(22f, 118f)
                                quadraticBezierTo(120f, -22f, 218f, 118f)
                            },
                            MascotColors.teal,
                            style = Stroke(7f, cap = StrokeCap.Round),
                        )
                        drawPath(
                            Path().apply {
                                moveTo(40f, 92f)
                                quadraticBezierTo(120f, -4f, 200f, 92f)
                            },
                            Color.White.copy(alpha = 0.3f),
                            style = Stroke(2f, cap = StrokeCap.Round),
                        )
                        drawRoundRect(tealBrush, topLeft = Offset(8f, 106f), size = Size(26f, 46f), cornerRadius = CornerRadius(11f, 11f))
                        drawRoundRect(tealBrush, topLeft = Offset(206f, 106f), size = Size(26f, 46f), cornerRadius = CornerRadius(11f, 11f))
                        drawRoundRect(Color.White.copy(alpha = 0.3f), topLeft = Offset(13f, 112f), size = Size(5f, 26f), cornerRadius = CornerRadius(2.5f, 2.5f))
                        drawRoundRect(Color.White.copy(alpha = 0.3f), topLeft = Offset(211f, 112f), size = Size(5f, 26f), cornerRadius = CornerRadius(2.5f, 2.5f))
                        drawPath(
                            Path().apply {
                                moveTo(20f, 150f)
                                quadraticBezierTo(26f, 200f, 82f, 198f)
                            },
                            MascotColors.teal,
                            style = Stroke(4f, cap = StrokeCap.Round),
                        )
                        if (listening) {
                            drawCircle(
                                MascotColors.live.copy(alpha = 0.35f * (1f - micPulse)),
                                6f + 6f * micPulse, Offset(86f, 198f),
                            )
                        }
                        drawCircle(
                            if (offline) Color(0xFFE06C75) else if (listening) MascotColors.live else MascotColors.teal,
                            6f, Offset(86f, 198f),
                        )
                        drawCircle(Color.White.copy(alpha = 0.6f), 1.8f, Offset(84f, 196f))
                    }
                }
            }
        }
    }
}
