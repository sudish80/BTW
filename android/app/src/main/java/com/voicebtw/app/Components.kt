package com.voicebtw.app

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin

val MonoFont = FontFamily.Monospace

/** Raised 3D key (lit top, dark edge, drop shadow) that sinks when pressed — port of React `Key`. */
@Composable
fun KeyButton(
    C: Palette,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: String = "primary",
    round: Boolean = false,
    width: Dp = 130.dp,
    height: Dp = 56.dp,
    dim: Boolean = false,
    onDown: (() -> Unit)? = null,
    onUp: (() -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    val (hi, mid, lo, edge, fg) = when (kind) {
        "neutral" -> KeyColors(C.element, C.element, C.panel, C.border, C.text)
        "secondary" -> KeyColors(C.secondaryHi, C.secondary, C.secondaryLo, C.secondaryEdge, C.onKey)
        else -> KeyColors(C.primaryHi, C.primary, C.primaryLo, C.primaryEdge, C.onKey)
    }
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    var wasPressed by remember { mutableStateOf(false) }
    LaunchedEffect(pressed) {
        if (pressed && !wasPressed) onDown?.invoke()
        if (!pressed && wasPressed) onUp?.invoke()
        wasPressed = pressed
    }
    val shape = RoundedCornerShape(if (round) height / 2 else 14.dp)
    Box(
        modifier
            .width(width)
            .height(height)
            .graphicsLayer {
                translationY = if (pressed) 5.dp.toPx() else 0f
            }
            .clip(shape)
            .background(Brush.verticalGradient(listOf(hi, mid, lo)))
            .border(0.dp, Color.Transparent, shape)
            .clickable(interactionSource = interaction, indication = null) { onClick() }
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        // bottom edge + shadow read as a solid block under the gradient face
        Box(
            Modifier
                .matchParentSize()
                .padding(top = height * 0.55f)
                .clip(shape)
                .background(edge.copy(alpha = 0.55f)),
        )
        Box(contentAlignment = Alignment.Center) {
            content()
        }
        if (dim) Box(Modifier.matchParentSize().background(C.bg.copy(alpha = 0.35f)))
        @Suppress("UNUSED_EXPRESSION")
        fg
    }
}

private data class KeyColors(val hi: Color, val mid: Color, val lo: Color, val edge: Color, val fg: Color)

/** Small pill action (Replay / Copy / Try again …) — port of React `GhostBtn`. */
@Composable
fun GhostBtn(C: Palette, label: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = C.element,
        border = androidx.compose.foundation.BorderStroke(1.dp, C.border),
        modifier = Modifier
            .height(38.dp)
            .clickable { onClick() }
            .semantics { contentDescription = label },
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) { content() }
    }
}

/** Segmented pill group (speed / voice / theme …) — port of React `Seg`. */
@Composable
fun Seg(
    C: Palette,
    value: String,
    options: List<Pair<String, String>>,
    onChange: (String) -> Unit,
) {
    // value comparison is by string so numeric options pass their label as the value
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        options.forEach { (v, label) ->
            val selected = value == v
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = if (selected) C.element else Color.Transparent,
                border = androidx.compose.foundation.BorderStroke(1.dp, if (selected) C.primary else C.border),
                modifier = Modifier
                    .height(44.dp)
                    .clickable { onChange(v) }
                    .semantics { contentDescription = label },
            ) {
                Box(Modifier.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                    Text(
                        label,
                        color = if (selected) C.link else C.text,
                        fontFamily = MonoFont,
                        fontWeight = FontWeight.Medium,
                        fontSize = 14.sp,
                    )
                }
            }
        }
    }
}

@Composable
fun ToggleRow(C: Palette, label: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clickable { onChange(!on) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = C.text, fontFamily = MonoFont, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Switch(
            checked = on,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = C.onKey,
                checkedTrackColor = C.primary,
                uncheckedThumbColor = C.muted,
                uncheckedTrackColor = C.border,
                uncheckedBorderColor = C.border,
            ),
        )
    }
}

/** Canvas mic glyph (avoids an icons dependency). */
@Composable
fun MicGlyph(color: Color, size: Dp = 38.dp) {
    Canvas(Modifier.size(size)) {
        val sw = this.size.minDimension
        val stroke = sw * 0.09f
        // capsule
        drawRoundRect(
            color,
            topLeft = Offset(sw * 0.38f, sw * 0.06f),
            size = Size(sw * 0.24f, sw * 0.48f),
            cornerRadius = CornerRadius(sw * 0.12f, sw * 0.12f),
        )
        // cradle arc
        drawArc(
            color,
            startAngle = 20f,
            sweepAngle = 140f,
            useCenter = false,
            topLeft = Offset(sw * 0.22f, sw * 0.18f),
            size = Size(sw * 0.56f, sw * 0.56f),
            style = Stroke(stroke, cap = StrokeCap.Round),
        )
        // stem
        drawLine(color, Offset(sw * 0.5f, sw * 0.74f), Offset(sw * 0.5f, sw * 0.94f), stroke, StrokeCap.Round)
    }
}

@Composable
fun StopGlyph(color: Color, size: Dp = 34.dp) {
    Canvas(Modifier.size(size)) {
        val sw = this.size.minDimension
        drawRoundRect(
            color,
            topLeft = Offset(sw * 0.18f, sw * 0.18f),
            size = Size(sw * 0.64f, sw * 0.64f),
            cornerRadius = CornerRadius(sw * 0.12f, sw * 0.12f),
        )
    }
}

@Composable
fun SpinnerGlyph(color: Color, size: Dp = 34.dp) {
    val t = rememberInfiniteTransition(label = "spin")
    val rot by t.animateFloat(
        initialValue = 0f, targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(700), RepeatMode.Restart),
        label = "rot",
    )
    Canvas(Modifier.size(size).graphicsLayer { rotationZ = rot }) {
        val sw = this.size.minDimension
        drawArc(
            color,
            startAngle = -60f,
            sweepAngle = 280f,
            useCenter = false,
            topLeft = Offset(sw * 0.08f, sw * 0.08f),
            size = Size(sw * 0.84f, sw * 0.84f),
            style = Stroke(sw * 0.1f, cap = StrokeCap.Round),
        )
    }
}

/** Animated equalizer bars while listening/speaking — port of React `Wave`. */
@Composable
fun Wave(color: Color) {
    val bars = listOf(10, 22, 14, 30, 18, 34, 20, 12, 28, 16, 32, 18, 10)
    val t = rememberInfiniteTransition(label = "wave")
    val phase by t.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Restart),
        label = "phase",
    )
    Row(
        Modifier.height(40.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        bars.forEachIndexed { i, h ->
            val scale = 0.45f + 0.55f * abs(sin((phase + i * 0.07f) * Math.PI.toFloat() * 2f))
            Box(
                Modifier
                    .width(5.dp)
                    .height((h * scale).dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(color),
            )
        }
    }
}

private val SCRAMBLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@#$%^&*()_+"

/** Characters scramble, then lock in one by one — port of React `DecryptedText`. */
@Composable
fun ScrambleText(text: String, color: Color, fontSize: androidx.compose.ui.unit.TextUnit = 13.sp, modifier: Modifier = Modifier) {
    var out by remember(text) { mutableStateOf(text) }
    LaunchedEffect(text) {
        var i = 0
        while (true) {
            val locked = i / 2
            if (locked >= text.length) {
                out = text
                break
            }
            out = text.mapIndexed { k, ch ->
                if (ch == ' ' || k < locked) ch else SCRAMBLE[kotlin.random.Random.nextInt(SCRAMBLE.length)]
            }.joinToString("")
            i++
            delay(30)
        }
    }
    Text(out, color = color, fontFamily = MonoFont, fontSize = fontSize, modifier = modifier)
}

/** A highlight band sweeps across the text — port of React `ShinyText` (brush offset). */
@Composable
fun ShinyText(text: String, color: Color, shine: Color, modifier: Modifier = Modifier) {
    val t = rememberInfiniteTransition(label = "shiny")
    val pos by t.animateFloat(
        initialValue = -0.3f, targetValue = 1.3f,
        animationSpec = infiniteRepeatable(tween(1800, easing = FastOutSlowInEasing), RepeatMode.Restart),
        label = "pos",
    )
    androidx.compose.foundation.layout.BoxWithConstraints(modifier) {
        val w = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val brush = Brush.linearGradient(
            colors = listOf(color, color, shine, color, color),
            start = Offset(w * pos - w * 0.25f, 0f),
            end = Offset(w * pos + w * 0.25f, 0f),
        )
        Text(text, style = androidx.compose.ui.text.TextStyle(brush = brush, fontFamily = MonoFont, fontSize = 15.sp))
    }
}

/** One word streaking in (fade + rise) — the Compose analogue of React's kinetic word reveal. */
@Composable
private fun AnimatedWord(word: Token, delayMs: Int, C: Palette, fontSize: androidx.compose.ui.unit.TextUnit) {
    var visible by remember(word.text, delayMs) { mutableStateOf(false) }
    LaunchedEffect(word.text, delayMs) {
        delay(delayMs.toLong())
        visible = true
    }
    val alpha by animateFloatAsState(if (visible) 1f else 0f, tween(280), label = "wordAlpha")
    val rise by animateFloatAsState(if (visible) 0f else 14f, tween(320), label = "wordRise")
    Box(Modifier.graphicsLayer { this.alpha = alpha; translationY = rise.dp.toPx() * 0.6f }) {
        if (word.code) {
            Surface(
                shape = RoundedCornerShape(7.dp),
                color = C.element,
                border = androidx.compose.foundation.BorderStroke(1.dp, C.border),
            ) {
                Text(
                    word.text,
                    color = C.link,
                    fontFamily = MonoFont,
                    fontSize = fontSize * 0.9f,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                )
            }
        } else {
            Text(word.text, color = C.text, fontFamily = MonoFont, fontSize = fontSize)
        }
    }
}

/** Words pop in one by one (capped delay for streamed answers) — port of React `KineticText`. */
@Composable
fun KineticText(
    text: String,
    keyStr: String,
    C: Palette,
    stepMs: Int = 80,
    capMs: Int = Int.MAX_VALUE,
    fontSize: androidx.compose.ui.unit.TextUnit = 15.sp,
) {
    val words = remember(text) { tokenize(text) }
    androidx.compose.foundation.layout.FlowRow(
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        words.forEachIndexed { i, w ->
            AnimatedWord(w, delayMs = min(i * stepMs, capMs), C = C, fontSize = fontSize)
        }
    }
    @Suppress("UNUSED_EXPRESSION")
    keyStr
}

/** Plain inline rendering with code chips — port of React `Inline`. */
@Composable
fun InlineText(text: String, C: Palette) {
    val styled: AnnotatedString = remember(text, C) {
        buildAnnotatedString {
            tokenize(text).forEach { tok ->
                if (tok.code) {
                    pushStyle(
                        SpanStyle(
                            background = C.element,
                            color = C.link,
                            fontFamily = MonoFont,
                            fontSize = 13.sp,
                        )
                    )
                    append(tok.text)
                    pop()
                } else {
                    append(tok.text)
                }
                append(" ")
            }
        }
    }
    Text(styled, color = C.text, fontFamily = MonoFont, fontSize = 14.sp, lineHeight = 22.sp)
}

/** Confirmed words solid, the word still being heard dim, blinking caret — port of React `LiveText`. */
@Composable
fun LiveText(finalText: String, interimText: String, C: Palette) {
    val t = rememberInfiniteTransition(label = "caret")
    val caretPhase by t.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(800), RepeatMode.Restart),
        label = "caretPhase",
    )
    val words = finalText.split(" ").filter { it.isNotEmpty() }.map { it to true } +
        interimText.split(" ").filter { it.isNotEmpty() }.map { it to false }
    Row(Modifier.fillMaxWidth()) {
        Text(
            buildAnnotatedString {
                if (words.isEmpty()) {
                    pushStyle(SpanStyle(color = C.muted))
                    append("say something… ")
                    pop()
                } else {
                    words.forEach { (w, done) ->
                        pushStyle(SpanStyle(color = if (done) C.text else C.muted))
                        append(w)
                        append(" ")
                        pop()
                    }
                }
                pushStyle(SpanStyle(color = C.link))
                append("|")
                pop()
            },
            fontFamily = MonoFont,
            fontSize = 15.sp,
            lineHeight = 21.sp,
            modifier = Modifier.graphicsLayer { alpha = if (caretPhase < 0.5f) 1f else 0.85f },
        )
        Spacer(Modifier.width(2.dp))
    }
}
