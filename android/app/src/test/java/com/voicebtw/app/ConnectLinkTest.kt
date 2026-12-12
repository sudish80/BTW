package com.voicebtw.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ConnectLinkTest {
    @Test
    fun `parses the backend startup QR deep link`() {
        val c = parseConnectLink(
            "voicebtw://connect?backend=http://192.168.1.9:7777&token=DmnJBYgxEsYvedTSA0GEBJUIfRQFH6DK"
        )
        assertEquals(Connection("http://192.168.1.9:7777", "DmnJBYgxEsYvedTSA0GEBJUIfRQFH6DK"), c)
    }

    @Test
    fun `parses the web prototype link too`() {
        val c = parseConnectLink("http://192.168.1.9:5173/?backend=http://192.168.1.9:7777&token=abc123")
        assertEquals(Connection("http://192.168.1.9:7777", "abc123"), c)
    }

    @Test
    fun `url-decodes parameter values`() {
        val c = parseConnectLink("voicebtw://connect?backend=http%3A%2F%2F10.0.2.2%3A7777&token=t%2Bo%3D")
        assertEquals(Connection("http://10.0.2.2:7777", "t+o="), c)
    }

    @Test
    fun `missing pieces return null`() {
        assertNull(parseConnectLink("voicebtw://connect?backend=http://x:7777"))
        assertNull(parseConnectLink("voicebtw://connect?token=abc"))
        assertNull(parseConnectLink("https://example.com/no-params"))
        assertNull(parseConnectLink("not a link at all"))
    }
}
