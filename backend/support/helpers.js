import { createApp } from "../src/app.js";
import { createMockAdapter } from "../src/adapters/mock.js";

export const TOKEN = "test-token";

export const baseConfig = (extra = {}) => ({
  host: "127.0.0.1", port: 0, token: TOKEN, agent: "mock", corsOrigin: "*", pollMs: 30,
  btwTimeoutMs: 5000, voiceHint: true, speech: {}, ...extra,
});

export async function startApp({ adapter = createMockAdapter({ delayMs: 2 }), config = {} } = {}) {
  const app = createApp({ config: baseConfig(config), adapter });
  const addr = await app.start(0, "127.0.0.1");
  return { app, adapter, base: `http://127.0.0.1:${addr.port}` };
}

export const auth = { Authorization: `Bearer ${TOKEN}` };
export const post = (base, path, body, headers = {}) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...auth, ...headers }, body: JSON.stringify(body) });

export async function openEvents(base, headers = {}) {
  const ac = new AbortController();
  const res = await fetch(`${base}/v1/events`, { headers: { ...auth, ...headers }, signal: ac.signal });
  const events = [];
  const waiters = [];
  (async () => {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let id, type = "message";
          const data = [];
          for (const l of block.split("\n")) {
            if (l.startsWith("id:")) id = Number(l.slice(3));
            else if (l.startsWith("event:")) type = l.slice(6).trim();
            else if (l.startsWith("data:")) data.push(l.slice(5).trim());
          }
          if (data.length) {
            events.push({ id, type, data: JSON.parse(data.join("\n")) });
            waiters.splice(0).forEach((w) => w());
          }
        }
      }
    } catch {}
  })();
  const waitFor = (pred, ms = 3000) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for event; saw: ${events.map((e) => e.type).join(",")}`)), ms);
      const check = () => {
        const hit = events.find(pred);
        if (hit) { clearTimeout(t); resolve(hit); } else waiters.push(check);
      };
      check();
    });
  return { events, waitFor, close: () => ac.abort() };
}
