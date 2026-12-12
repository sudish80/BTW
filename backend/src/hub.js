// Server-sent events with a replay buffer, so a phone that drops off Wi-Fi can resume
// with Last-Event-ID and never misses (or repeats) an answer.
export class Hub {
  constructor(max = 500) {
    this.seq = 0;
    this.max = max;
    this.buf = [];
    this.clients = new Set();
  }

  emit(type, data) {
    const ev = { id: ++this.seq, type, data };
    this.buf.push(ev);
    if (this.buf.length > this.max) this.buf.shift();
    for (const res of this.clients) this.#write(res, ev);
    return ev;
  }

  #write(res, ev) {
    res.write(`id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`);
  }

  attach(req, res, snapshot, since = 0, extraHeaders = {}) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...extraHeaders,
    });
    res.write("retry: 2000\n\n");
    if (since > 0) for (const ev of this.buf) if (ev.id > since) this.#write(res, ev);
    // The snapshot has no id, so it never moves the client's Last-Event-ID
    res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
    this.clients.add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.on("close", () => {
      clearInterval(ping);
      this.clients.delete(res);
    });
  }

  close() {
    for (const res of this.clients) res.end();
    this.clients.clear();
  }
}
