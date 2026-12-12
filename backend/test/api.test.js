import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createMockAdapter } from "../src/adapters/mock.js";
import { startApp, openEvents, post, auth } from "../support/helpers.js";

const live = [];
async function boot(opts) {
  const s = await startApp(opts);
  live.push(s.app);
  return s;
}
after(async () => { for (const a of live) await a.stop(); });

test("health is public, everything else needs the token", async () => {
  const { base } = await boot();
  const h = await (await fetch(`${base}/v1/health`)).json();
  assert.equal(h.ok, true);
  assert.equal(h.agent, "mock");
  assert.equal((await fetch(`${base}/v1/sessions`)).status, 401);
  assert.equal((await fetch(`${base}/v1/sessions`, { headers: { Authorization: "Bearer nope" } })).status, 401);
  assert.equal((await fetch(`${base}/v1/sessions?token=test-token`)).status, 200);
  const pre = await fetch(`${base}/v1/btw`, { method: "OPTIONS" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
});

test("lists sessions with their link state", async () => {
  const { base } = await boot();
  const { sessions } = await (await fetch(`${base}/v1/sessions`, { headers: auth })).json();
  assert.deepEqual(sessions.map((s) => [s.id, s.link]), [["mock-1", "working"], ["mock-2", "idle"], ["mock-3", "working"]]);
});

test("a question streams queued → start → deltas → done", async () => {
  const { base } = await boot();
  const ev = await openEvents(base);
  await ev.waitFor((e) => e.type === "snapshot");
  const r = await post(base, "/v1/btw", { sessionId: "mock-1", question: "Why Postgres?" });
  assert.equal(r.status, 202);
  const { id } = await r.json();
  const done = await ev.waitFor((e) => e.type === "answer.done" && e.data.id === id);
  const mine = ev.events.filter((e) => e.data.id === id).map((e) => e.type);
  assert.equal(mine[0], "answer.queued");
  assert.equal(mine[1], "answer.start");
  assert.ok(mine.filter((t) => t === "answer.delta").length > 3);
  assert.equal(mine.at(-1), "answer.done");
  const joined = ev.events.filter((e) => e.type === "answer.delta" && e.data.id === id).map((e) => e.data.text).join("").trim();
  assert.equal(joined, done.data.text);
  const rec = await (await fetch(`${base}/v1/btw/${id}`, { headers: auth })).json();
  assert.equal(rec.state, "done");
  ev.close();
});

test("every answer event carries the requestId, so the app can match it before the POST returns", async () => {
  const { base } = await boot();
  const ev = await openEvents(base);
  const r = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "hi", requestId: "abc-123" })).json();
  await ev.waitFor((e) => e.type === "answer.done" && e.data.id === r.id);
  const mine = ev.events.filter((e) => e.data.id === r.id);
  assert.ok(mine.length > 4);
  assert.ok(mine.every((e) => e.data.requestId === "abc-123"));
  ev.close();
});

test("questions to one session are answered in order, never interleaved", async () => {
  const { base } = await boot();
  const ev = await openEvents(base);
  const ids = [];
  for (const q of ["one", "two", "three"]) ids.push((await (await post(base, "/v1/btw", { sessionId: "mock-1", question: q })).json()).id);
  await ev.waitFor((e) => e.type === "answer.done" && e.data.id === ids[2]);
  const order = ev.events.filter((e) => ["answer.start", "answer.done"].includes(e.type)).map((e) => `${e.type}:${ids.indexOf(e.data.id)}`);
  assert.deepEqual(order, ["answer.start:0", "answer.done:0", "answer.start:1", "answer.done:1", "answer.start:2", "answer.done:2"]);
  ev.close();
});

test("a retried requestId is not run (or spoken) twice", async () => {
  const { base } = await boot();
  const a = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "hi", requestId: "req-1" })).json();
  const b = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "hi", requestId: "req-1" })).json();
  assert.equal(a.id, b.id);
  assert.equal(b.duplicate, true);
});

test("cancelling a running question stops it and the next one still works", async () => {
  const { base } = await boot({ adapter: createMockAdapter({ delayMs: 40 }) });
  const ev = await openEvents(base);
  const { id } = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "slow" })).json();
  await ev.waitFor((e) => e.type === "answer.delta" && e.data.id === id);
  const c = await (await post(base, `/v1/btw/${id}/cancel`, {})).json();
  assert.equal(c.state, "cancelled");
  await ev.waitFor((e) => e.type === "answer.cancelled" && e.data.id === id);
  const next = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "again" })).json();
  await ev.waitFor((e) => e.type === "answer.done" && e.data.id === next.id);
  assert.equal(ev.events.some((e) => e.type === "answer.done" && e.data.id === id), false);
  ev.close();
});

test("agent errors reach the app as answer.error", async () => {
  const { base } = await boot();
  const ev = await openEvents(base);
  const { id } = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "please fail" })).json();
  const err = await ev.waitFor((e) => e.type === "answer.error" && e.data.id === id);
  assert.match(err.data.message, /mock failure/);
  ev.close();
});

test("validates input", async () => {
  const { base } = await boot();
  assert.equal((await post(base, "/v1/btw", { sessionId: "mock-1", question: "  " })).status, 400);
  assert.equal((await post(base, "/v1/btw", { sessionId: "mock-1", question: "x".repeat(2001) })).status, 400);
  assert.equal((await post(base, "/v1/btw", { question: "hi" })).status, 400);
  assert.equal((await post(base, "/v1/btw", { sessionId: "nope", question: "hi" })).status, 404);
  assert.equal((await fetch(`${base}/v1/btw/nope`, { headers: auth })).status, 404);
  assert.equal((await post(base, "/v1/stt", {})).status, 501);
  assert.equal((await post(base, "/v1/tts", { text: "hi" })).status, 501);
});

test("a dropped phone resumes with Last-Event-ID and misses nothing", async () => {
  const { base } = await boot();
  const first = await openEvents(base);
  const a = await (await post(base, "/v1/btw", { sessionId: "mock-1", question: "first" })).json();
  const queued = await first.waitFor((e) => e.type === "answer.queued" && e.data.id === a.id);
  first.close(); // connection lost right after the question was accepted
  await new Promise((r) => setTimeout(r, 300));
  const second = await openEvents(base, { "Last-Event-ID": String(queued.id) });
  const done = await second.waitFor((e) => e.type === "answer.done" && e.data.id === a.id);
  assert.ok(done.data.text.length > 10);
  assert.equal(second.events.some((e) => e.type === "answer.queued"), false); // not repeated
  second.close();
});

test("working → idle becomes a one-time 'done' status", async () => {
  const { base, adapter } = await boot();
  const ev = await openEvents(base);
  await ev.waitFor((e) => e.type === "snapshot");
  adapter.setLink("mock-1", "idle");
  const s = await ev.waitFor((e) => e.type === "status" && e.data.sessionId === "mock-1" && e.data.link === "done");
  assert.equal(s.data.link, "done");
  adapter.setLink("mock-1", "buildError");
  await ev.waitFor((e) => e.type === "status" && e.data.sessionId === "mock-1" && e.data.link === "buildError");
  ev.close();
});

test("an unreachable agent turns every session offline and rejects questions", async () => {
  let down = false;
  const inner = createMockAdapter({ delayMs: 2 });
  const adapter = { ...inner, sessions: async () => { if (down) throw new Error("ECONNREFUSED"); return inner.sessions(); } };
  const { base } = await boot({ adapter });
  const ev = await openEvents(base);
  await ev.waitFor((e) => e.type === "snapshot");
  down = true;
  await ev.waitFor((e) => e.type === "backend" && e.data.state === "offline");
  const off = await ev.waitFor((e) => e.type === "status" && e.data.link === "offline");
  assert.ok(off);
  assert.equal((await post(base, "/v1/btw", { sessionId: "mock-1", question: "hi" })).status, 503);
  down = false;
  await ev.waitFor((e) => e.type === "backend" && e.data.state === "online");
  ev.close();
});
