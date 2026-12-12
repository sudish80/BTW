// Voice BTW backend client. Plain fetch plus a streaming SSE reader, so the same code runs in
// browsers and Node 18+. Kotlin port: OkHttp + an EventSource (or a line reader) with the same routes.

const FRIENDLY = {
  unauthorized: "The access token was rejected.",
  agent_offline: "The coding agent is offline.",
  unknown_session: "That session is no longer available.",
  question_too_long: "That question is too long.",
  question_required: "There was no question to send.",
  queue_full: "Too many questions are waiting. Try again in a moment.",
  stt_not_configured: "Speech-to-text isn’t set up on the backend.",
  tts_not_configured: "Text-to-speech isn’t set up on the backend.",
};

export function createApi({ baseUrl, token, fetchImpl = fetch }) {
  const base = baseUrl.replace(/\/$/, "");
  const auth = { Authorization: `Bearer ${token}` };

  async function req(path, { method = "GET", body, signal } = {}) {
    const res = await fetchImpl(base + path, {
      method,
      signal,
      headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw new Error(FRIENDLY[json?.error] || json?.error || `Request failed (${res.status})`);
    return json;
  }

  return {
    health: () => req("/v1/health"),
    sessions: () => req("/v1/sessions").then((j) => j.sessions),
    status: () => req("/v1/status"),
    btw: (sessionId, question, requestId) => req("/v1/btw", { method: "POST", body: { sessionId, question, requestId } }),
    result: (id) => req(`/v1/btw/${id}`),
    cancel: (id) => req(`/v1/btw/${id}/cancel`, { method: "POST", body: {} }),

    // Optional server-side speech (503/501 if the backend has no STT_CMD / TTS_CMD)
    async stt(blob) {
      const res = await fetchImpl(`${base}/v1/stt`, { method: "POST", headers: { ...auth, "Content-Type": blob.type || "audio/wav" }, body: blob });
      const j = await res.json();
      if (!res.ok) throw new Error(FRIENDLY[j.error] || j.error);
      return j.text;
    },
    async tts(text, speed = 1) {
      const res = await fetchImpl(`${base}/v1/tts`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ text, speed }) });
      if (!res.ok) throw new Error(FRIENDLY[(await res.json()).error] || "Speech failed");
      return res.blob();
    },

    // Event stream with automatic reconnect. Resumes from the last event id, so nothing is missed or repeated.
    // onEvent({ id, type, data }), onState("open" | "closed")
    events(onEvent, onState = () => {}) {
      let closed = false;
      let ac = null;
      let lastId = 0;
      let wait = 1000;
      (async () => {
        while (!closed) {
          ac = new AbortController();
          try {
            const res = await fetchImpl(`${base}/v1/events`, {
              headers: { ...auth, ...(lastId ? { "Last-Event-ID": String(lastId) } : {}) },
              signal: ac.signal,
            });
            if (!res.ok) throw new Error(String(res.status));
            onState("open");
            wait = 1000;
            const reader = res.body.getReader();
            const dec = new TextDecoder();
            let buf = "";
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let i;
              while ((i = buf.indexOf("\n\n")) >= 0) {
                const block = buf.slice(0, i);
                buf = buf.slice(i + 2);
                let id = 0;
                let type = "message";
                const data = [];
                for (const line of block.split("\n")) {
                  if (line.startsWith("id:")) id = Number(line.slice(3));
                  else if (line.startsWith("event:")) type = line.slice(6).trim();
                  else if (line.startsWith("data:")) data.push(line.slice(5).trim());
                }
                if (id) lastId = id;
                if (data.length) onEvent({ id, type, data: JSON.parse(data.join("\n")) });
              }
            }
          } catch {
            if (closed) return;
          }
          if (closed) return;
          onState("closed");
          await new Promise((r) => setTimeout(r, wait));
          wait = Math.min(wait * 2, 8000);
        }
      })();
      return {
        close() {
          closed = true;
          ac?.abort();
        },
      };
    },
  };
}

// Reads ?backend=http://host:7777&token=... once, keeps them for the tab (sessionStorage),
// and removes the token from the address bar. Returns null when no backend is configured (demo mode).
export function apiFromUrl(loc = typeof location !== "undefined" ? location : null) {
  if (!loc) return null;
  const q = new URLSearchParams(loc.search);
  const env = import.meta.env || {};
  let backend = q.get("backend") || env.VITE_BACKEND || "";
  let token = q.get("token") || env.VITE_TOKEN || "";
  try {
    const store = typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (store) {
      if (backend && token) store.setItem("voice-btw", JSON.stringify({ backend, token }));
      else {
        const saved = JSON.parse(store.getItem("voice-btw") || "null");
        if (saved) ({ backend, token } = saved);
      }
    }
    if (q.has("token") && typeof history !== "undefined") {
      q.delete("token");
      history.replaceState(null, "", loc.pathname + (q.toString() ? `?${q}` : ""));
    }
  } catch {}
  return backend && token ? createApi({ baseUrl: backend, token }) : null;
}
