package com.voicebtw.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier

class MainActivity : ComponentActivity() {
    // Held in state so a scan/deep-link arriving via onNewIntent (app already open)
    // is picked up by VoiceBtwApp without recreating the activity.
    private var deepLink by mutableStateOf<Connection?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        deepLink = parseDeepLink(intent)
        setContent {
            Surface(Modifier.fillMaxSize()) {
                VoiceBtwApp(deepLink = deepLink)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        parseDeepLink(intent)?.let { deepLink = it }
    }

    /**
     * voicebtw://connect?backend=http://192.168.1.9:7777&token=… — the payload of the
     * QR code the backend prints at startup; same params as the web prototype's link.
     */
    private fun parseDeepLink(intent: Intent?): Connection? {
        val raw = intent?.dataString ?: return null
        if (!raw.startsWith("voicebtw://")) return null
        return parseConnectLink(raw)
    }
}
