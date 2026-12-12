# Voice BTW backend API (v1)

Base URL: `http://<computer-ip>:7777`. Every route except `GET /v1/health` needs the token, either as
`Authorization: Bearer <token>` or `?token=<token>`. Responses are JSON. Errors look like `{ "error": "code" }`.

## Routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/health` | `{ ok, version, agent, backend, uptime }`. No token needed. |
| GET | `/v1/sessions` | `{ sessions: [{ id, name, link }] }` |
| GET | `/v1/status` | `{ agent, backend, detail, sessions }` |
| GET | `/v1/events` | Server-sent events (see below). Supports `Last-Event-ID` and `?since=`. |
| POST | `/v1/btw` | Ask a side question. Body `{ sessionId, question, requestId? }`. Returns `202 { id, state, position, duplicate }`. |
| GET | `/v1/btw/:id` | `{ id, requestId, sessionId, question, state, text, error, createdAt }`. Use it to recover after a dropped connection. |
| POST | `/v1/btw/:id/cancel` | Cancels a queued or running question. |
| POST | `/v1/stt` | Raw audio in, `{ text }` out. `501` unless `STT_CMD` is set. |
| POST | `/v1/tts` | `{ text, speed? }` in, audio out. `501` unless `TTS_CMD` is set. Code and markup are stripped before speaking. |

Error codes: `unauthorized` 401, `question_required` / `question_too_long` / `session_required` 400,
`unknown_session` 404, `agent_offline` 503, `queue_full` 429, `payload_too_large` 413.

## Link states (per session)

`working` the agent is busy, `idle` it is waiting, `done` it just finished (shown until it works again),
`buildError` the agent reported a failure, `offline` the backend can't reach the agent.

## Events

Each event has an increasing `id` (except `snapshot`), an event name, and a JSON `data` payload.

| Event | Data |
|---|---|
| `snapshot` | `{ agent, backend, detail, sessions }`. Sent right after connecting. Has no id. |
| `status` | `{ sessionId, link }` |
| `backend` | `{ state: "online" \| "offline", detail? }` |
| `answer.queued` | `{ id, requestId, sessionId, position }` |
| `answer.start` | `{ id, requestId, sessionId }` |
| `answer.delta` | `{ id, requestId, index, text }`. Append `text`. Agents that answer in one piece arrive as sentence chunks. |
| `answer.done` | `{ id, requestId, text }`. `text` is the full answer. |
| `answer.error` | `{ id, requestId, message }` |
| `answer.cancelled` | `{ id, requestId }` |

Match events to your question with `requestId` (generate a UUID per question). The events can arrive before the
`POST /v1/btw` response does, so never wait for that response to start listening.

### Guarantees

- Questions to one session are answered one at a time, in the order they were accepted.
- Retrying a `POST /v1/btw` with the same `requestId` returns the original question (`duplicate: true`) and does not run it again.
- After a dropped connection, reconnect with `Last-Event-ID` set to the last id you saw. Missed events are replayed
  (the last 500 are kept). If you were gone longer, `GET /v1/btw/:id` returns the stored answer.
- Speak an answer once per `id`. Use `answer.done` (or the deltas) but not both.

## Kotlin notes

- SSE: OkHttp `EventSources` (okhttp-sse) with the header `Last-Event-ID` on reconnect, or read lines from `ResponseBody.source()`.
- Parse `data:` as JSON into a sealed class keyed by `event:`.
- Speech: `SpeechRecognizer` with `EXTRA_PARTIAL_RESULTS` for live text, `TextToSpeech` for answers (use the same
  "that file" rule for file names), or call `/v1/stt` and `/v1/tts` to use whisper.cpp and Piper on the computer.
