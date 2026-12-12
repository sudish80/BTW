import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClaudeTmuxAdapter, extractOverlay } from "../src/adapters/claude-tmux.js";

const fakeTmux = new URL("../support/fixtures/fake-tmux.mjs", import.meta.url).pathname;
const stateFile = path.join(os.tmpdir(), `fake-tmux-${process.pid}.json`);
process.env.FAKE_TMUX_STATE = stateFile;

test("finds Claude Code panes and reports whether they are working", async () => {
  fs.rmSync(stateFile, { force: true });
  const a = createClaudeTmuxAdapter({ tmuxBin: fakeTmux });
  assert.deepEqual(await a.sessions(), [{ id: "%1", name: "shop-api", link: "working" }]);
});

test("types /btw into the pane, reads the overlay, then dismisses it", async () => {
  fs.rmSync(stateFile, { force: true });
  const a = createClaudeTmuxAdapter({ tmuxBin: fakeTmux, quietMs: 120, pollMs: 30 });
  const answer = await a.btw({ sessionId: "%1", question: "Why Postgres?", signal: new AbortController().signal });
  assert.equal(answer, "It uses Postgres for relational data.\nSee db/schema.ts.");
  assert.equal(JSON.parse(fs.readFileSync(stateFile, "utf8")).open, false); // Escape was sent
});

test("extractOverlay ignores the pane above the question", () => {
  const pane = "noise\n/btw earlier question\nold answer\nPress Space to dismiss\nnoise\n│ /btw what now\n│ New answer\nPress Escape to dismiss";
  assert.equal(extractOverlay(pane, "what now"), "New answer");
  assert.equal(extractOverlay("nothing here", "what now"), "");
});
