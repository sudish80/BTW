import { randomUUID } from "node:crypto";
import { sentences } from "./text.js";

// Runs side questions one at a time per session (so answers keep their order),
// de-duplicates retries by requestId, and lets the client cancel queued or running questions.
export class BtwManager {
  constructor({ adapter, hub, maxQueue = 20, keep = 200, timeoutMs = 180000 }) {
    this.adapter = adapter;
    this.hub = hub;
    this.maxQueue = maxQueue;
    this.keep = keep;
    this.timeoutMs = timeoutMs;
    this.records = new Map();
    this.byRequest = new Map();
    this.chains = new Map();
  }

  view(rec) {
    const { id, requestId, sessionId, question, state, text, error, createdAt } = rec;
    return { id, requestId, sessionId, question, state, text, error, createdAt };
  }

  get(id) {
    const rec = this.records.get(id);
    return rec ? this.view(rec) : null;
  }

  submit({ sessionId, question, requestId }) {
    if (requestId && this.byRequest.has(requestId)) {
      return { ...this.view(this.records.get(this.byRequest.get(requestId))), duplicate: true };
    }
    const chain = this.chains.get(sessionId) ?? { tail: Promise.resolve(), pending: 0 };
    if (chain.pending >= this.maxQueue) {
      const e = new Error("queue_full");
      e.status = 429;
      throw e;
    }
    const rec = {
      id: randomUUID(), requestId: requestId || null, sessionId, question,
      state: "queued", text: "", error: null, createdAt: Date.now(), position: chain.pending,
    };
    this.records.set(rec.id, rec);
    if (rec.requestId) this.byRequest.set(rec.requestId, rec.id);
    while (this.records.size > this.keep) {
      const [oldId, old] = this.records.entries().next().value;
      this.records.delete(oldId);
      if (old.requestId) this.byRequest.delete(old.requestId);
    }
    chain.pending++;
    chain.tail = chain.tail.then(() => this.#run(rec)).finally(() => { chain.pending--; });
    this.chains.set(sessionId, chain);
    this.hub.emit("answer.queued", { id: rec.id, requestId: rec.requestId, sessionId, position: rec.position });
    return { ...this.view(rec), position: rec.position };
  }

  cancel(id) {
    const rec = this.records.get(id);
    if (!rec) return null;
    if (rec.state === "queued" || rec.state === "running") {
      rec.cancelRequested = true;
      rec.state = "cancelled";
      rec.ac?.abort(new Error("cancelled"));
      this.hub.emit("answer.cancelled", { id: rec.id, requestId: rec.requestId });
    }
    return this.view(rec);
  }

  async #run(rec) {
    if (rec.cancelRequested) return;
    rec.state = "running";
    rec.ac = new AbortController();
    const timer = setTimeout(() => rec.ac.abort(new Error("timeout")), this.timeoutMs);
    this.hub.emit("answer.start", { id: rec.id, requestId: rec.requestId, sessionId: rec.sessionId });
    let index = 0;
    let streamed = false;
    const delta = (text) => {
      if (!text || rec.cancelRequested) return;
      streamed = true;
      rec.text += text;
      this.hub.emit("answer.delta", { id: rec.id, requestId: rec.requestId, index: index++, text });
    };
    try {
      const full = await this.adapter.btw(
        { sessionId: rec.sessionId, question: rec.question, signal: rec.ac.signal },
        delta
      );
      if (rec.cancelRequested) return;
      const text = (typeof full === "string" && full.trim()) || rec.text.trim();
      if (!text) throw new Error("The agent returned an empty answer. Try asking again.");
      // Agents that answer in one piece (OpenCode) are sent as sentence chunks, so the app can start speaking early
      if (!streamed) for (const s of sentences(text)) delta(`${s} `);
      rec.text = text;
      rec.state = "done";
      this.hub.emit("answer.done", { id: rec.id, requestId: rec.requestId, text });
    } catch (e) {
      if (rec.cancelRequested) return;
      rec.state = "error";
      rec.error = e.message === "timeout" ? "The agent took too long to answer." : String(e.message || e);
      this.hub.emit("answer.error", { id: rec.id, requestId: rec.requestId, message: rec.error });
    } finally {
      clearTimeout(timer);
    }
  }
}
