import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createOpenCodeAdapter } from "../src/adapters/opencode.js";
import { BTW_INSTRUCTIONS, VOICE_HINT } from "../src/text.js";

const stop = (f) => { f.server.close(); f.server.closeAllConnections(); };

function fake(routes) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
    const hit = routes[`${req.method} ${req.url}`];
    if (!hit) { res.writeHead(404); return res.end(); }
    const out = typeof hit === "function" ? hit(seen.at(-1)) : hit;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(out));
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}

test("OpenCode 2.x: lists sessions, hides subtasks, marks active ones working", async () => {
  const f = await fake({
    "GET /api/session": [
      { id: "s1", title: "Shop", time: { updated: 2 } },
      { id: "s2", title: "Docs", time: { updated: 1 } },
      { id: "c1", parentID: "s1", title: "subtask" },
    ],
    "GET /api/session/active": ["s1"],
  });
  const a = createOpenCodeAdapter({ baseUrl: f.url });
  assert.deepEqual(await a.sessions(), [
    { id: "s1", name: "Shop", link: "working" },
    { id: "s2", name: "Docs", link: "idle" },
  ]);
  stop(f);
});

test("/btw calls session.generate with OpenCode's own instructions and basic auth", async () => {
  const f = await fake({ "POST /api/session/s1/generate": () => ({ text: "  Because the data is relational.  ", tokens: {}, cost: 0 }) });
  const a = createOpenCodeAdapter({ baseUrl: f.url, password: "pw" });
  const text = await a.btw({ sessionId: "s1", question: "Why Postgres?", signal: undefined });
  assert.equal(text, "Because the data is relational.");
  const call = f.seen.at(-1);
  assert.equal(call.auth, `Basic ${Buffer.from("opencode:pw").toString("base64")}`);
  assert.ok(call.body.prompt.startsWith(BTW_INSTRUCTIONS));
  assert.ok(call.body.prompt.includes(VOICE_HINT));
  assert.ok(call.body.prompt.endsWith("\n\nWhy Postgres?"));
  stop(f);
});

test("the voice hint can be switched off", async () => {
  const f = await fake({ "POST /api/session/s1/generate": () => ({ text: "ok" }) });
  const a = createOpenCodeAdapter({ baseUrl: f.url, voiceHint: false });
  await a.btw({ sessionId: "s1", question: "hi" });
  assert.equal(f.seen.at(-1).body.prompt, `${BTW_INSTRUCTIONS}\n\nhi`);
  stop(f);
});

test("older servers: falls back to /session and /session/status", async () => {
  const f = await fake({
    "GET /api/session": null, // 404 below because route is missing
    "GET /session": [{ id: "s1", title: "Old" }, { id: "s2", title: "Idle one" }],
    "GET /session/status": { s1: { type: "busy" }, s2: { type: "idle" } },
  });
  const a = createOpenCodeAdapter({ baseUrl: f.url });
  // "GET /api/session": null resolves to a falsy route, so the fake returns 404 and the adapter falls back
  assert.deepEqual(await a.sessions(), [
    { id: "s1", name: "Old", link: "working" },
    { id: "s2", name: "Idle one", link: "idle" },
  ]);
  stop(f);
});

test("a server without the generate endpoint gives a clear error", async () => {
  const f = await fake({});
  const a = createOpenCodeAdapter({ baseUrl: f.url });
  await assert.rejects(() => a.btw({ sessionId: "s1", question: "hi" }), /needs OpenCode 2\.x/);
  stop(f);
});

test("a dead server rejects, so the monitor can mark everything offline", async () => {
  const a = createOpenCodeAdapter({ baseUrl: "http://127.0.0.1:1" });
  await assert.rejects(() => a.sessions());
});
