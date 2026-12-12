import { btwPrompt } from "../text.js";

// OpenCode's own /btw is a TUI plugin that calls session.generate with a short instruction,
// shows result.text, and never touches the transcript. This adapter makes the same call over
// HTTP: POST {prefix}/session/:id/generate { prompt }. The question is answered from the
// session's own context, with no new session and no change to the running task.
// (Upstream counts the tokens and cost of that call toward the session totals.)
export function createOpenCodeAdapter({
  baseUrl,
  username = "opencode",
  password = "",
  apiPrefix = "/api",
  voiceHint = true,
  fetchImpl = fetch,
}) {
  const base = baseUrl.replace(/\/$/, "");
  const headers = () => {
    const h = { "Content-Type": "application/json" };
    if (password) h.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
    return h;
  };

  async function call(pathname, { method = "GET", body, signal } = {}) {
    const res = await fetchImpl(base + pathname, {
      method,
      headers: headers(),
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
    if (!res.ok) {
      const e = new Error(`OpenCode ${method} ${pathname} returned ${res.status}`);
      e.status = res.status;
      throw e;
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  // Try the 2.x path first, then the older unprefixed one
  async function first(paths, opts) {
    let last;
    for (const p of [...new Set(paths)]) {
      try {
        return await call(p, opts);
      } catch (e) {
        if (e.status !== 404) throw e;
        last = e;
      }
    }
    throw last;
  }

  const items = (j) => (Array.isArray(j) ? j : j?.data ?? j?.sessions ?? j?.items ?? []);
  const idOf = (x) => (typeof x === "string" ? x : x?.id ?? x?.sessionID);

  async function activeIds() {
    try {
      const j = await first([`${apiPrefix}/session/active`, "/session/status"]);
      if (Array.isArray(j) || Array.isArray(j?.data) || Array.isArray(j?.sessions)) return new Set(items(j).map(idOf));
      if (j && typeof j === "object") {
        // v1 shape: { [sessionID]: { type: "busy" | "idle" | "retry" } }
        return new Set(Object.entries(j).filter(([, v]) => v && v.type !== "idle").map(([k]) => k));
      }
    } catch (e) {
      if (!e.status) throw e; // network failure means offline; an HTTP error just means "unknown"
    }
    return new Set();
  }

  return {
    name: "opencode",

    async sessions() {
      const list = items(await first([`${apiPrefix}/session`, "/session"]));
      const active = await activeIds();
      return list
        .filter((s) => !s.parentID) // hide subtask sessions
        .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
        .slice(0, 8)
        .map((s) => ({ id: s.id, name: s.title || s.slug || s.id, link: active.has(s.id) ? "working" : "idle" }));
    },

    async btw({ sessionId, question, signal }) {
      try {
        const j = await call(`${apiPrefix}/session/${encodeURIComponent(sessionId)}/generate`, {
          method: "POST",
          body: { prompt: btwPrompt(question, { voiceHint }) },
          signal,
        });
        return String(j?.text ?? j?.data?.text ?? "").trim();
      } catch (e) {
        if (e.status === 404) {
          throw new Error("This OpenCode server has no session generate endpoint. /btw needs OpenCode 2.x.");
        }
        throw e;
      }
    },
  };
}
