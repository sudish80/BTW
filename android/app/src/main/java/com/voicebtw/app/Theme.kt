package com.voicebtw.app

import androidx.compose.ui.graphics.Color

// Port of the DARK / LIGHT palettes in app/src/VoiceBtwMobile.jsx.
// Mascot colors (M) never change with theme or agent.
data class Palette(
    val bg: Color,
    val panel: Color,
    val element: Color,
    val border: Color,
    val text: Color,
    val muted: Color,
    val link: Color,
    val primary: Color,
    val secondary: Color,
    val success: Color,
    val error: Color,
    val primaryHi: Color,
    val primaryLo: Color,
    val primaryEdge: Color,
    val secondaryHi: Color,
    val secondaryLo: Color,
    val secondaryEdge: Color,
    val onKey: Color,
    val shadow: Color,
    val scrim: Color,
)

private val DARK = Palette(
    bg = Color(0xFF0A0A0A), panel = Color(0xFF141414), element = Color(0xFF1E1E1E),
    border = Color(0xFF484848), text = Color(0xFFEEEEEE), muted = Color(0xFF808080),
    link = Color(0xFFFAB283), primary = Color(0xFFFAB283), secondary = Color(0xFF5C9CF5),
    success = Color(0xFF7FD88F), error = Color(0xFFE06C75),
    primaryHi = Color(0xFFFFD6B8), primaryLo = Color(0xFFE8946A), primaryEdge = Color(0xFFA85F38),
    secondaryHi = Color(0xFFA5C8FF), secondaryLo = Color(0xFF3F78C9), secondaryEdge = Color(0xFF274F8F),
    onKey = Color(0xFF0A0A0A), shadow = Color(0x8C000000), scrim = Color(0x99000000),
)

private val LIGHT = Palette(
    bg = Color(0xFFFFFFFF), panel = Color(0xFFFAFAFA), element = Color(0xFFF0F0F0),
    border = Color(0xFFC8C8C8), text = Color(0xFF1A1A1A), muted = Color(0xFF666666),
    link = Color(0xFF2A62B8), primary = Color(0xFF3B7DD8), secondary = Color(0xFF7B5BB6),
    success = Color(0xFF2F8A4A), error = Color(0xFFD1383D),
    primaryHi = Color(0xFF9CC3F4), primaryLo = Color(0xFF2F68BA), primaryEdge = Color(0xFF1D4684),
    secondaryHi = Color(0xFFA5C8FF), secondaryLo = Color(0xFF3F78C9), secondaryEdge = Color(0xFF274F8F),
    onKey = Color(0xFFFFFFFF), shadow = Color(0x59000000), scrim = Color(0x99000000),
)

// Claude Code gets its own terracotta accent; everything else stays.
private val CLAUDE_DARK = Palette(
    bg = Color(0xFF0A0A0A), panel = Color(0xFF141414), element = Color(0xFF1E1E1E),
    border = Color(0xFF484848), text = Color(0xFFEEEEEE), muted = Color(0xFF808080),
    link = Color(0xFFE8906F), primary = Color(0xFFD97757), secondary = Color(0xFF5C9CF5),
    success = Color(0xFF7FD88F), error = Color(0xFFE06C75),
    primaryHi = Color(0xFFF2B49C), primaryLo = Color(0xFFB85C3E), primaryEdge = Color(0xFF8A4029),
    secondaryHi = Color(0xFFA5C8FF), secondaryLo = Color(0xFF3F78C9), secondaryEdge = Color(0xFF274F8F),
    onKey = Color(0xFF0A0A0A), shadow = Color(0x8C000000), scrim = Color(0x99000000),
)

private val CLAUDE_LIGHT = Palette(
    bg = Color(0xFFFFFFFF), panel = Color(0xFFFAFAFA), element = Color(0xFFF0F0F0),
    border = Color(0xFFC8C8C8), text = Color(0xFF1A1A1A), muted = Color(0xFF666666),
    link = Color(0xFF9A4426), primary = Color(0xFFB9572F), secondary = Color(0xFF7B5BB6),
    success = Color(0xFF2F8A4A), error = Color(0xFFD1383D),
    primaryHi = Color(0xFFF2B49C), primaryLo = Color(0xFFB85C3E), primaryEdge = Color(0xFF8A4029),
    secondaryHi = Color(0xFFA5C8FF), secondaryLo = Color(0xFF3F78C9), secondaryEdge = Color(0xFF274F8F),
    onKey = Color(0xFFFFFFFF), shadow = Color(0x59000000), scrim = Color(0x99000000),
)

fun paletteFor(theme: String, agent: String): Palette = when {
    agent == "claude" && theme == "light" -> CLAUDE_LIGHT
    agent == "claude" -> CLAUDE_DARK
    theme == "light" -> LIGHT
    else -> DARK
}

/** Pando's own colors — identical in every theme. */
object MascotColors {
    val ink = Color(0xFF2B2118)
    val gold = Color(0xFFEFB53F)
    val goldLight = Color(0xFFFFDD83)
    val goldDark = Color(0xFFC48020)
    val teal = Color(0xFF1E7F61)
    val tealLight = Color(0xFF35BE93)
    val tealDark = Color(0xFF134F3B)
    val cream = Color(0xFFFFF8EA)
    val muzzleMid = Color(0xFFF3E7CC)
    val muzzleDark = Color(0xFFD5C29A)
    val pink = Color(0xFFE8707A)
    val earRim = Color(0xFF6B5A47)
    val live = Color(0xFF7FD88F)
    val inkLight = Color(0xFF5E4D3F)
    val inkDark = Color(0xFF120E0A)
}

fun Palette.toneColor(tone: String): Color = when (tone) {
    "success" -> success
    "error" -> error
    "link" -> link
    "secondary" -> secondary
    else -> muted
}
