package com.voicebtw.app

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** TextToSpeech wrapper — the Kotlin `speak()`/`stopSpeech()` from the React header notes. */
class Speaker(context: Context) : TextToSpeech.OnInitListener {
    private val tts = TextToSpeech(context.applicationContext, this)
    @Volatile private var ready = false

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            ready = true
            tts.language = Locale.getDefault()
        }
    }

    /** [onDone] fires on utterance end/error; guard with a token on the caller side. */
    fun speak(text: String, rate: Float, pitch: Float, utteranceId: String, onDone: () -> Unit) {
        if (!ready) {
            onDone()
            return
        }
        tts.setSpeechRate(rate)
        tts.setPitch(pitch)
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) {
                if (id == utteranceId) onDone()
            }

            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) {
                if (id == utteranceId) onDone()
            }

            override fun onError(id: String?, code: Int) {
                if (id == utteranceId) onDone()
            }
        })
        tts.speak(toSpeech(text), TextToSpeech.QUEUE_FLUSH, null, utteranceId)
    }

    fun stop() {
        try {
            tts.stop()
        } catch (e: Exception) {
        }
    }

    fun shutdown() {
        try {
            tts.stop()
            tts.shutdown()
        } catch (e: Exception) {
        }
    }

    companion object {
        fun available(context: Context): Boolean =
            try {
                SpeechRecognizer.isRecognitionAvailable(context)
            } catch (e: Exception) {
                false
            }
    }
}

/** Short UI beeps — the Android analogue of the web `chime()` helper (approximate tones). */
class Beeper {
    private var gen: ToneGenerator? = null

    /** One soft beep per note, spaced like the web chime's 90ms arpeggio. */
    fun chime(notes: List<Int>) {
        if (notes.isEmpty()) return
        try {
            val g = gen ?: ToneGenerator(AudioManager.STREAM_MUSIC, 40).also { gen = it }
            notes.forEachIndexed { i, _ ->
                Thread {
                    try {
                        Thread.sleep(i * 90L)
                        g.startTone(ToneGenerator.TONE_PROP_BEEP, 110)
                    } catch (e: Exception) {
                    }
                }.start()
            }
        } catch (e: Exception) {
        }
    }

    fun release() {
        try {
            gen?.release()
        } catch (e: Exception) {
        }
        gen = null
    }
}

/**
 * Live speech-to-text with partial results — Kotlin `SpeechRecognizer` with
 * EXTRA_PARTIAL_RESULTS (see the React header notes). Must be created/used on the
 * main thread; call [destroy] when done. One instance per listening turn.
 */
class LiveRecognizer(
    context: Context,
    private val onResult: (finalText: String, interimText: String) -> Unit,
    private val onError: () -> Unit,
    private val onEnd: () -> Unit,
) : RecognitionListener {
    private val recognizer: SpeechRecognizer? =
        try {
            SpeechRecognizer.createSpeechRecognizer(context.applicationContext).also { it.setRecognitionListener(this) }
        } catch (e: Exception) {
            null
        }

    /** Returns false when recognition cannot start (caller falls back to typing). */
    fun start(): Boolean {
        val r = recognizer ?: return false
        return try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                // Note: no public continuous-mode extra exists; most devices end a turn on silence.
            }
            r.startListening(intent)
            true
        } catch (e: Exception) {
            false
        }
    }

    fun stop() {
        try {
            recognizer?.stopListening()
        } catch (e: Exception) {
        }
    }

    fun destroy() {
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (e: Exception) {
        }
    }

    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}

    override fun onEndOfSpeech() {
        onEnd()
    }

    override fun onError(error: Int) {
        onError()
        onEnd()
    }

    override fun onResults(results: Bundle?) {
        val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty()
        onResult(texts.firstOrNull().orEmpty(), "")
    }

    override fun onPartialResults(partialResults: Bundle?) {
        val texts = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty()
        onResult("", texts.firstOrNull().orEmpty())
        // Interim text lives in `live.interim` on the caller side; finals arrive via onResults.
    }

    override fun onEvent(eventType: Int, params: Bundle?) {}
}
