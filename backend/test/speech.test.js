import { test, after } from "node:test";
import assert from "node:assert/strict";
import { speakable, sentences } from "../src/text.js";
import { splitArgs, transcribe, synthesize } from "../src/speech.js";
import { startApp, post, auth } from "../support/helpers.js";

const node = process.execPath;
const whisper = new URL("../support/fixtures/fake-whisper.mjs", import.meta.url).pathname;
const piper = new URL("../support/fixtures/fake-piper.mjs", import.meta.url).pathname;
const sttCmd = `"${node}" "${whisper}" {input}`;
const ttsCmd = `"${node}" "${piper}" {output} {length_scale}`;

test("speakable drops code and markup, and names files instead of reading paths", () => {
  const md = "## Why\nI used **PostgreSQL** in `db/schema.ts` and called `useState`.\n```js\nconst x = 1;\n```\n- see [docs](http://x.y)";
  assert.equal(speakable(md), "Why I used PostgreSQL in that file and called useState. see docs");
});

test("sentences split on punctuation and blank lines", () => {
  assert.deepEqual(sentences("One. Two! Three?\n\nFour"), ["One.", "Two!", "Three?", "Four"]);
});

test("splitArgs keeps quoted paths together", () => {
  assert.deepEqual(splitArgs('a "b c" {input}'), ["a", "b c", "{input}"]);
});

test("transcribe runs the configured command and strips timestamps", async () => {
  assert.equal(await transcribe(Buffer.from("fake audio"), { cmd: sttCmd }), "why did you pick postgres");
});

test("synthesize pipes speakable text in and returns the audio file", async () => {
  const audio = await synthesize("Use `db/schema.ts` today.", { cmd: ttsCmd, speed: 2 });
  assert.equal(audio.toString(), "RIFF|scale=0.50|Use that file today.");
});

const live = [];
after(async () => { for (const a of live) await a.stop(); });

test("the /v1/stt and /v1/tts endpoints use the configured commands", async () => {
  const { app, base } = await startApp({ config: { speech: { sttCmd, ttsCmd, ttsMime: "audio/wav" } } });
  live.push(app);
  const stt = await fetch(`${base}/v1/stt`, { method: "POST", headers: { ...auth, "Content-Type": "audio/wav" }, body: Buffer.from("fake audio") });
  assert.deepEqual(await stt.json(), { text: "why did you pick postgres" });
  const tts = await post(base, "/v1/tts", { text: "Hello there.", speed: 1 });
  assert.equal(tts.headers.get("content-type"), "audio/wav");
  assert.equal(Buffer.from(await tts.arrayBuffer()).toString(), "RIFF|scale=1.00|Hello there.");
  assert.equal((await post(base, "/v1/tts", { text: " " })).status, 400);
});
