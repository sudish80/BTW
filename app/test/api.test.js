import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../backend/src/app.js";
import { createMockAdapter } from "../../backend/src/adapters/mock.js";
import { createApi, apiFromUrl } from "../src/api.js";

const config = { host: "127.0.0.1", port: 0, token: "tok", agent: "mock", corsOrigin: "*", pollMs: 30, btwTimeoutMs: 5000, speech: {} };
const app = createApp({ config, adapter: createMockAdapter({ delayMs: 2 }) });
const addr = await app.start(0, "127.0.0.1");
const base = `http://127.0.0.1:${addr.port}`;
after(() => app.stop());

const until = (fn, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => (fn() ? resolve() : Date.now() - t0 > ms ? reject(new Error("timeout")) : setTimeout(tick, 15));
    tick();
  });

test("health, sessions and friendly errors", async () => {
  const api = createApi({ baseUrl: base, token: "tok" });
  assert.equal((await api.health()).agent, "mock");
  assert.equal((await api.sessions()).length, 3);
  const bad = createApi({ baseUrl: base, token: "wrong" });
  await assert.rejects(() => bad.sessions(), /token was rejected/);
  await assert.rejects(() => api.btw("mock-1", ""), /no question/);
});

test("a question streams in through the event reader and matches by requestId", async () => {
  const api = createApi({ baseUrl: base, token: "tok" });
  const events = [];
  const sub = api.events((e) => events.push(e));
  await until(() => events.some((e) => e.type === "snapshot"));
  const requestId = "client-req-1";
  const r = await api.btw("mock-1", "Why Postgres?", requestId);
  await until(() => events.some((e) => e.type === "answer.done" && e.data.requestId === requestId));
  const mine = events.filter((e) => e.data.requestId === requestId);
  assert.ok(mine.some((e) => e.type === "answer.delta"));
  assert.equal((await api.result(r.id)).state, "done");
  sub.close();
});

test("cancel works through the client", async () => {
  const slow = createApp({ config: { ...config }, adapter: createMockAdapter({ delayMs: 50 }) });
  const a = await slow.start(0, "127.0.0.1");
  const api = createApi({ baseUrl: `http://127.0.0.1:${a.port}`, token: "tok" });
  const events = [];
  const sub = api.events((e) => events.push(e));
  const r = await api.btw("mock-1", "slow one", "c1");
  await until(() => events.some((e) => e.type === "answer.delta"));
  await api.cancel(r.id);
  await until(() => events.some((e) => e.type === "answer.cancelled"));
  sub.close();
  await slow.stop();
});

test("the event stream reconnects by itself and reports its state", async () => {
  const api = createApi({ baseUrl: base, token: "tok" });
  const states = [];
  const events = [];
  const sub = api.events((e) => events.push(e), (s) => states.push(s));
  await until(() => events.filter((e) => e.type === "snapshot").length === 1);
  app.hub.close(); // the server drops every stream, like a Wi-Fi blip
  await until(() => events.filter((e) => e.type === "snapshot").length === 2, 5000);
  assert.deepEqual(states.slice(0, 3), ["open", "closed", "open"]);
  sub.close();
});

test("apiFromUrl needs both backend and token", () => {
  assert.equal(apiFromUrl({ search: "", pathname: "/" }), null);
  assert.equal(apiFromUrl({ search: "?backend=http://x:1", pathname: "/" }), null);
  assert.ok(apiFromUrl({ search: "?backend=http://x:1&token=t", pathname: "/" }));
});
