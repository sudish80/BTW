# Voice BTW — Android (Kotlin / Jetpack Compose)

Native port of the React prototype in `../app/`. Same state model (`phase`, `link`,
`mood`, `sheet`), same backend API (`../docs/API.md`), no webview.

## Build & run

```bash
cd android
./gradlew :app:assembleDebug     # APK: app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:testDebugUnitTest # JVM unit tests (text utils, SSE parser)
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Requires a JDK 17+ and an Android SDK (platform 35). `local.properties`
(`sdk.dir=…`) is machine-local and gitignored — Android Studio writes it for you.

## Connecting to the backend

Start the backend on your computer (`../backend`, `AGENT=mock` for a demo), then either:

- **Scan the QR code**: the backend prints a QR at startup (also saved as
  `backend/voice-btw-qr.png`). In the app: **Settings → Scan QR code** and point the
  camera at it — it connects immediately. Scanning it with the phone's built-in
  camera also works: it opens the `voicebtw://connect?…` deep link in the app,
  including while the app is already open.
- **Settings → Backend connection**: enter the backend URL and token printed at
  backend startup, tap **Connect**. Saved for next launch.
- **Deep link** (same params as the web prototype):

  ```bash
  adb shell am start -a android.intent.action.VIEW \
    -d 'voicebtw://connect?backend=http://192.168.1.9:7777&token=YOUR_TOKEN'
  ```

Without a connection the app runs in **demo mode** with canned answers, exactly
like the React version. The microphone needs the `RECORD_AUDIO` permission
(runtime prompt); text input/suggestions always work.

## Files

| File | Port of |
|---|---|
| `VoiceBtwApp.kt` | `app/src/VoiceBtwMobile.jsx` — state, live/demo flow, layout |
| `ApiClient.kt` | `app/src/api.js` — REST + SSE (OkHttp line reader, `Last-Event-ID` resume, backoff) |
| `Speech.kt` | `speechSynthesis`/`SpeechRecognition` → `TextToSpeech` + `SpeechRecognizer` (partial results), `chime()` → `ToneGenerator` |
| `Mascot.kt` | the SVG Pando → Compose `Canvas` (same 240×300 design space, poses/moods) |
| `QrScanner.kt` | in-app QR scanner (CameraX + ML Kit) for the backend's startup QR |
| `Components.kt` | React Bits ports: 3D key, kinetic/shiny/scramble text, wave |
| `Theme.kt` | `DARK`/`LIGHT` palettes + Claude accent |
| `Store.kt` | `localStorage` → `SharedPreferences` (settings, history, connection) |
| `TextUtil.kt` | `backend/src/text.js` + frontend token helpers |

## Notes / known simplifications

- Builds and unit tests pass; **not yet run on a device/emulator** (none available
  where this was built). First run should sanity-check mic permission flow and a
  live question against the real backend.
- `SpeechRecognizer` continuous mode has no public API; turns end on silence on
  most devices (finals accumulate across results in `VoiceBtwApp`).
- The `chime()` arpeggio is approximated with `ToneGenerator` beeps (no pitch control).
- Pando is redrawn with canvas shapes; a few background SVG gradient niceties are
  simplified, but poses, moods, headset, sparkles/Zzz/sweat reactions are kept.
- Launcher/splash icon uses the square Pando artwork (`voice-btw-app-icon.png`,
  generated into all mipmap densities + adaptive icon on `#15110E`); the wide
  `voice/btw` wordmark (`voice-btw-logo-horizontal.png`) is shown on a dark strip
  at the top of Settings so its light text stays readable in the light theme.
- The debug APK grew with CameraX + ML Kit for the QR scanner (~35 MB debug).
