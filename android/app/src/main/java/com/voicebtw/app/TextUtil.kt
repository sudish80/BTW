package com.voicebtw.app

// Port of backend/src/text.js + the frontend text helpers.
// Pure Kotlin (no Android APIs) so it is unit-testable on the JVM.

/** One word of a chat/code answer: `code` tokens are rendered as chips and handled specially for speech. */
data class Token(val text: String, val code: Boolean)

private val CODE_RE = Regex("`[^`]+`")
private val FILE_RE = Regex("/|\\.[A-Za-z0-9]{1,5}$")

fun looksLikeFile(code: String): Boolean = code.contains("/") || Regex("\\.\\w{1,5}$").containsMatchIn(code)

/** Split into words, keeping `code` spans as single code tokens. Mirrors `tokens()` in the React app. */
fun tokenize(text: String): List<Token> {
    val out = mutableListOf<Token>()
    var last = 0
    for (m in CODE_RE.findAll(text)) {
        text.substring(last, m.range.first).split(" ").filter { it.isNotEmpty() }
            .forEach { out += Token(it, code = false) }
        out += Token(m.value.trim('`'), code = true)
        last = m.range.last + 1
    }
    text.substring(last).split(" ").filter { it.isNotEmpty() }
        .forEach { out += Token(it, code = false) }
    return out
}

/** File names become "that file"; other code words are read as plain words. Mirrors `toSpeech()`. */
fun toSpeech(text: String): String =
    text.replace(CODE_RE) { m ->
        val c = m.value.trim('`')
        if (FILE_RE.containsMatchIn(c)) "that file" else c
    }

/**
 * What the speaker should say: no code blocks, no markup, file names become "that file".
 * Port of `speakable()` in backend/src/text.js (used by the server-side Piper path; the
 * Android TextToSpeech path uses [toSpeech] on the client via the Speaker).
 */
fun speakable(text: String): String = text
    .replace(Regex("```[\\s\\S]*?```"), " ")
    .replace(CODE_RE) { m ->
        val c = m.value.trim('`')
        if (looksLikeFile(c)) "that file" else c
    }
    .replace(Regex("\\[([^\\]]+)\\]\\([^)]+\\)"), "$1")
    .replace(Regex("<[^>]+>"), " ")
    .replace(Regex("^#{1,6}\\s*", RegexOption.MULTILINE), "")
    .replace(Regex("^\\s*[-*+]\\s+", RegexOption.MULTILINE), "")
    .replace(Regex("(\\*\\*|__|\\*|_)(.+?)\\1")) { m -> m.groupValues[2] }
    .replace("|", ", ")
    .replace(Regex("[ \\t]+"), " ")
    .replace(Regex("\\s*\\n\\s*"), " ")
    .trim()

/** Split an answer into sentence chunks so speech can start early. Mirrors `sentences()`. */
fun sentenceChunks(text: String): List<String> = text
    .replace("\r", "")
    .split(Regex("(?<=[.!?])\\s+|\\n{2,}"))
    .map { it.trim() }
    .filter { it.isNotEmpty() }
