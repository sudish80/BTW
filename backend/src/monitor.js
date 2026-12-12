// Polls the agent for its sessions and turns raw states into the app's link states:
//   working | idle | done | buildError | offline
// "done" appears when a session goes from working to idle and stays until it works again.
export class Monitor {
  constructor({ adapter, hub, pollMs = 2000 }) {
    this.adapter = adapter;
    this.hub = hub;
    this.pollMs = pollMs;
    this.state = "unknown";
    this.detail = "";
    this.sessions = [];
    this.links = new Map();
    this.timer = null;
  }

  async poll() {
    try {
      const list = await this.adapter.sessions();
      if (this.state !== "online") {
        this.state = "online";
        this.detail = "";
        this.hub.emit("backend", { state: "online" });
      }
      this.sessions = list.map((s) => {
        const prev = this.links.get(s.id);
        const link =
          s.link === "working" ? "working"
          : s.link === "buildError" ? "buildError"
          : prev === "working" || prev === "done" ? "done"
          : "idle";
        if (link !== prev) {
          this.links.set(s.id, link);
          this.hub.emit("status", { sessionId: s.id, link });
        }
        return { id: s.id, name: s.name, link };
      });
    } catch (e) {
      if (this.state !== "offline") {
        this.state = "offline";
        this.detail = String(e.message || e);
        this.hub.emit("backend", { state: "offline", detail: this.detail });
        for (const s of this.sessions) {
          this.links.set(s.id, "offline");
          this.hub.emit("status", { sessionId: s.id, link: "offline" });
        }
        this.sessions = this.sessions.map((s) => ({ ...s, link: "offline" }));
      }
    }
  }

  snapshot() {
    return { agent: this.adapter.name, backend: this.state, detail: this.detail, sessions: this.sessions };
  }

  start() {
    this.timer = setInterval(() => this.poll(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
  }
}
