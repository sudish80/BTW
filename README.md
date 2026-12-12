# Voice BTW

Talk to your coding agent while it works. You speak a side question, the agent answers from its current
conversation, and Pando (a panda-leopard mascot) says the answer back. The main task is not interrupted.

```
 phone app  ──HTTP + SSE──▶  backend (on your computer)  ──▶  OpenCode server  (session.generate)
 (React → Kotlin)            queue, status, replay            Claude Code in tmux (experimental)
```

- `backend/`: Node 18+ server (one dependency, `qrcode`, for the startup scan-to-connect QR). 27 tests.
- `app/`: the React UI (Vite). Runs on its own in demo mode, or live against the backend. 5 tests.
- `android/`: the native Kotlin/Jetpack Compose app (port of `app/`). Builds to an APK; 13 unit tests.
- `design/`: the single-file demo version of the UI (no backend, no build).
- `docs/API.md`: the routes and events your Kotlin app will use.

## Try it in two minutes (no coding agent needed)

```bash
cd backend
cp .env.example .env        # AGENT=mock is the default
npm start                   # prints a token and a link

cd ../app
npm install
npm run dev                 # open the link the backend printed
```

The link looks like `http://localhost:5173/?backend=http://192.168.1.20:7777&token=...`. Open it on your computer or,
on the same Wi-Fi, your phone. Tap the mic, speak (or type if your browser has no speech recognition), and send.

## Use it with OpenCode

1. Start OpenCode's server: `OPENCODE_SERVER_PASSWORD=secret opencode serve --port 4096`.
2. In `backend/.env` set `AGENT=opencode` and `OPENCODE_SERVER_PASSWORD=secret`.
3. `npm start`.

OpenCode's own `/btw` is a TUI plugin that calls `session.generate` with a short instruction and shows `result.text`,
without touching the conversation. The backend makes the same call over HTTP (`POST /api/session/:id/generate`)
with the same instruction text, so it does not create a second agent or session. It needs OpenCode 2.x. Upstream counts
the tokens and cost of that call toward the session totals, and the answer arrives in one piece (the backend splits
it into sentences so the app can start speaking early).

## Use it with Claude Code (experimental)

Claude Code's `/btw` is a CLI slash command: it answers from the current conversation, uses no tools, and is not saved to
history. I found no documented API for it, so the adapter runs Claude Code inside **tmux**, types `/btw <question>`,
reads the overlay from the pane, then presses Escape.

1. Start Claude Code inside tmux.
2. In `backend/.env` set `AGENT=claude` (optionally `CLAUDE_TMUX_TARGETS=shop=%3`).
3. `npm start`.

Caveats: it types into that terminal's input box, so don't ask while you are typing there; the overlay's wording can
change between Claude Code versions (see `extractOverlay` in `src/adapters/claude-tmux.js`); "working" is detected from
the "esc to interrupt" hint. Tested against a fake tmux, not a real Claude Code.

## Reaching the backend from your phone

- Same Wi-Fi works if your firewall allows port 7777. Away from home, use Tailscale or a similar private network.
- Everything needs the token. The backend can only ask side questions and read session names. It cannot run tools.
- It speaks plain HTTP. Do not put it on the open internet without TLS in front of it.
- A phone **browser** only allows microphone speech recognition on HTTPS or localhost. The native Kotlin app is not
  limited this way. For the web prototype over Wi-Fi, expose it through an HTTPS tunnel or type the question.

## Settings (`backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `AGENT` | `mock` | `mock`, `opencode` or `claude` |
| `PORT` / `HOST` | `7777` / `0.0.0.0` | Where to listen |
| `VOICE_BTW_TOKEN` | generated | Saved to `.voice-btw-token` on first start |
| `VOICE_HINT` | `true` | Asks the agent for short, code-free answers because they are read aloud |
| `OPENCODE_URL` | `http://127.0.0.1:4096` | OpenCode server |
| `OPENCODE_API_PREFIX` | `/api` | Empty for older servers |
| `STT_CMD` / `TTS_CMD` | empty | Optional whisper.cpp / Piper commands (see `.env.example`) |

## Tests

```bash
cd backend && npm test      # API, ordering, cancel, resume, OpenCode + Claude adapters, speech
cd app && npm install && npm test   # client against the real backend, incl. auto-reconnect
```

## What is verified and what is not

- Verified here: the backend end to end with the mock agent; the OpenCode adapter and Claude adapter against fakes;
  the app's client against the real backend; the live-mode UI in a simulated browser (connect, ask, stream, history).
- Not verified: a real OpenCode server and a real Claude Code (not available where this was built). The OpenCode
  adapter follows OpenCode's own `/btw` source and its server docs, and reads session lists tolerantly, but check
  `GET /api/session` on your server if sessions don't show up. The hardest part of the Claude Code path is the overlay parser.
- Not built: streaming TTS, `buildError` detection for OpenCode (the status exists, the adapter never sets it).
- The Kotlin app in `android/` builds and its unit tests pass, but it has not run on a device or emulator yet.

## Kotlin app

`android/` is the port: `VoiceBtwApp.kt` mirrors the React state model (`phase`, `link`, `mood`, `sheet`),
`ApiClient.kt` ports `app/src/api.js` (OkHttp + a manual SSE line reader with `Last-Event-ID` resume),
`Speech.kt` maps the web speech hooks to `TextToSpeech`/`SpeechRecognizer`, and Pando is redrawn in Compose
`Canvas`. Connect it with Settings → Backend connection, or a `voicebtw://connect?backend=…&token=…` deep link.
See `android/README.md`.
