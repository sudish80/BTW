import http from "node:http";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { Hub } from "./hub.js";
import { Monitor } from "./monitor.js";
import { BtwManager } from "./btw.js";
import { transcribe, synthesize } from "./speech.js";
import { httpError } from "./util.js";

const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

async function readBody(req, limit) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) throw httpError(413, "payload_too_large");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, limit = 1e6) {
  const b = await readBody(req, limit);
  if (!b.length) return {};
  try {
    return JSON.parse(b.toString("utf8"));
  } catch {
    throw httpError(400, "invalid_json");
  }
}

export function createApp({ config, adapter }) {
  const hub = new Hub();
  const monitor = new Monitor({ adapter, hub, pollMs: config.pollMs });
  const btw = new BtwManager({ adapter, hub, timeoutMs: config.btwTimeoutMs });
  const tokenDigest = sha(config.token);
  const cors = {
    "Access-Control-Allow-Origin": config.corsOrigin,
    "Access-Control-Allow-Headers": "authorization, content-type, last-event-id",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };

  const json = (res, code, body) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", ...cors });
    res.end(JSON.stringify(body));
  };

  const authed = (req, url) => {
    const h = req.headers.authorization || "";
    const t = h.startsWith("Bearer ") ? h.slice(7) : url.searchParams.get("token") || "";
    return crypto.timingSafeEqual(sha(t), tokenDigest);
  };

  async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;
    const m = req.method;
    if (m === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    if (m === "GET" && p === "/v1/health") {
      return json(res, 200, { ok: true, version: VERSION, agent: adapter.name, backend: monitor.state, uptime: Math.round(process.uptime()) });
    }
    if (!p.startsWith("/v1/")) throw httpError(404, "not_found");
    if (!authed(req, url)) throw httpError(401, "unauthorized");

    if (m === "GET" && p === "/v1/sessions") return json(res, 200, { sessions: monitor.snapshot().sessions });
    if (m === "GET" && p === "/v1/status") return json(res, 200, monitor.snapshot());
    if (m === "GET" && p === "/v1/events") {
      const since = Number(req.headers["last-event-id"] || url.searchParams.get("since") || 0) || 0;
      return hub.attach(req, res, monitor.snapshot(), since, cors);
    }

    if (m === "POST" && p === "/v1/btw") {
      const body = await readJson(req);
      const question = typeof body.question === "string" ? body.question.trim() : "";
      if (!question) throw httpError(400, "question_required");
      if (question.length > 2000) throw httpError(400, "question_too_long");
      const snap = monitor.snapshot();
      const sessionId = body.sessionId || (snap.sessions.length === 1 ? snap.sessions[0].id : "");
      if (!sessionId) throw httpError(400, "session_required");
      if (snap.backend === "offline") throw httpError(503, "agent_offline");
      if (!snap.sessions.some((s) => s.id === sessionId)) throw httpError(404, "unknown_session");
      const requestId = typeof body.requestId === "string" ? body.requestId.slice(0, 80) : undefined;
      const rec = btw.submit({ sessionId, question, requestId });
      return json(res, 202, { id: rec.id, state: rec.state, position: rec.position ?? 0, duplicate: !!rec.duplicate });
    }

    let mm;
    if ((mm = p.match(/^\/v1\/btw\/([\w-]+)$/)) && m === "GET") {
      const rec = btw.get(mm[1]);
      if (!rec) throw httpError(404, "not_found");
      return json(res, 200, rec);
    }
    if ((mm = p.match(/^\/v1\/btw\/([\w-]+)\/cancel$/)) && m === "POST") {
      const rec = btw.cancel(mm[1]);
      if (!rec) throw httpError(404, "not_found");
      return json(res, 200, rec);
    }

    if (m === "POST" && p === "/v1/stt") {
      if (!config.speech.sttCmd) throw httpError(501, "stt_not_configured");
      const audio = await readBody(req, 25e6);
      if (!audio.length) throw httpError(400, "audio_required");
      const ext = (req.headers["content-type"] || "").includes("webm") ? "webm" : "wav";
      return json(res, 200, { text: await transcribe(audio, { cmd: config.speech.sttCmd, ext }) });
    }
    if (m === "POST" && p === "/v1/tts") {
      if (!config.speech.ttsCmd) throw httpError(501, "tts_not_configured");
      const body = await readJson(req);
      if (typeof body.text !== "string" || !body.text.trim()) throw httpError(400, "text_required");
      const audio = await synthesize(body.text.slice(0, 4000), { cmd: config.speech.ttsCmd, speed: Number(body.speed) || 1 });
      res.writeHead(200, { "Content-Type": config.speech.ttsMime, "Content-Length": audio.length, ...cors });
      return res.end(audio);
    }
    throw httpError(404, "not_found");
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (res.headersSent) return res.end();
      const status = e.status || 500;
      if (status === 500) console.error(e);
      json(res, status, { error: status === 500 ? "internal_error" : e.message });
    });
  });

  return {
    server, hub, monitor, btw,
    async start(port = config.port, host = config.host) {
      await monitor.poll();
      monitor.start();
      await new Promise((ok, bad) => {
        server.once("error", bad);
        server.listen(port, host, ok);
      });
      return server.address();
    },
    async stop() {
      monitor.stop();
      hub.close();
      const closed = new Promise((r) => server.close(r));
      server.closeAllConnections?.();
      await closed;
    },
  };
}
