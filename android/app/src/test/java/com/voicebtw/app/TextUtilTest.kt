package com.voicebtw.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TextUtilTest {
    @Test
    fun `speakable drops code blocks and markup`() {
        val out = speakable("Done **now**:\n\n```kt\nval x = 1\n```\nSee `db/schema.ts` and [docs](http://x).")
        assertTrue(out, !out.contains("```"))
        assertTrue(out, !out.contains("val x"))
        assertTrue(out, out.contains("Done now:"))
        assertTrue(out, out.contains("that file"))
        assertTrue(out, out.contains("docs"))
    }

    @Test
    fun `speakable keeps plain code words`() {
        assertEquals("Use postgres here.", speakable("Use `postgres` here."))
    }

    @Test
    fun `tokenize marks backtick spans as code`() {
        val tokens = tokenize("in `db/schema.ts` now")
        assertEquals(listOf(Token("in", false), Token("db/schema.ts", true), Token("now", false)), tokens)
    }

    @Test
    fun `toSpeech turns file paths into that file`() {
        assertEquals("edit that file please", toSpeech("edit `auth/session.ts` please"))
        assertEquals("read postgres docs", toSpeech("read `postgres` docs"))
    }

    @Test
    fun `sentenceChunks splits on punctuation and blank lines`() {
        assertEquals(
            listOf("One here.", "Two there?", "Three!"),
            sentenceChunks("One here. Two there?\n\nThree!"),
        )
    }
}
