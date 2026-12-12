package com.voicebtw.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SseParserTest {
    @Test
    fun `parses id event and data lines`() {
        val raw = parseSseBlock("id: 42\nevent: answer.delta\ndata: {\"text\":\"hi\"}")
        assertEquals(RawSse(42L, "answer.delta", "{\"text\":\"hi\"}"), raw)
    }

    @Test
    fun `snapshot has no id`() {
        val raw = parseSseBlock("event: snapshot\ndata: {\"backend\":\"online\"}")
        assertEquals(0L, raw?.id)
        assertEquals("snapshot", raw?.type)
    }

    @Test
    fun `comments and retry lines alone produce nothing`() {
        assertNull(parseSseBlock(": ping"))
        assertNull(parseSseBlock("retry: 2000"))
        assertNull(parseSseBlock(""))
    }

    @Test
    fun `multi-line data is joined`() {
        val raw = parseSseBlock("id: 7\nevent: answer.done\ndata: {\"a\":1,\ndata: \"b\":2}")
        assertEquals("{\"a\":1,\n\"b\":2}", raw?.dataText)
    }
}
