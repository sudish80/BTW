import { execFile } from "node:child_process";
import path from "node:path";
import { sleep } from "../util.js";

// EXPERIMENTAL. Claude Code's /btw is a CLI slash command (an overlay that answers from the
// current conversation, with no tools, and is never saved to history). No documented API
// exposes it, so this adapter drives a Claude Code TUI running inside tmux: it types
// `/btw <question>`, reads the overlay off the pane, then dismisses it with Escape.
// It does not touch the main task, but it types into the pane's input box, so avoid asking
// while you are typing in that terminal yourself. Overlay wording may change between versions.
export function extractOverlay(paneText, question) {
  const lines = paneText.split("\n");
  const key = question.slice(0, 24);
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].includes("/btw") && lines[i].includes(key)) {
      start = i;
      break;
    }
  }
  if (start < 0) return "";
  const out = [];
  for (const raw of lines.slice(start + 1)) {
    if (/dismiss|press (space|enter|esc)/i.test(raw)) break;
    const line = raw.replace(/[│╭╮╰╯─┃┏┓┗┛━]/g, "").replace(/\s+$/g, "").replace(/^ {1,2}/, "");
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function createClaudeTmuxAdapter({
  tmuxBin = "tmux",
  targets = "",
  quietMs = 1500,
  pollMs = 350,
  maxWaitMs = 90000,
  execFileImpl = execFile,
}) {
  const tmux = (args) =>
    new Promise((resolve, reject) =>
      execFileImpl(tmuxBin, args, { maxBuffer: 4e6 }, (e, out) => (e ? reject(e) : resolve(String(out))))
    );
  const capture = (id) => tmux(["capture-pane", "-p", "-t", id, "-S", "-200"]);
  // Claude Code shows "esc to interrupt" while it is working
  const isWorking = (text) => /esc to interrupt/i.test(text.split("\n").slice(-15).join("\n"));

  async function panes() {
    if (targets) {
      return targets.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
        const [name, target] = s.includes("=") ? s.split("=") : [s, s];
        return { id: target, name };
      });
    }
    const out = await tmux(["list-panes", "-a", "-F", "#{pane_id}\t#{session_name}\t#{pane_current_command}\t#{pane_current_path}"]);
    return out
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split("\t"))
      .filter(([, , cmd]) => /^(claude|node)$/i.test(cmd))
      .map(([id, sess, , cwd]) => ({ id, name: path.basename(cwd || "") || sess }));
  }

  return {
    name: "claude",

    async sessions() {
      const list = await panes();
      const rows = await Promise.all(
        list.map(async (p) => {
          try {
            return { ...p, link: isWorking(await capture(p.id)) ? "working" : "idle" };
          } catch {
            return null; // pane closed since the listing
          }
        })
      );
      return rows.filter(Boolean);
    },

    async btw({ sessionId, question, signal }) {
      const q = question.replace(/\s+/g, " ").trim();
      await tmux(["send-keys", "-t", sessionId, "-l", `/btw ${q}`]);
      await tmux(["send-keys", "-t", sessionId, "Enter"]);
      let last = "";
      let stableSince = Date.now();
      const deadline = Date.now() + maxWaitMs;
      try {
        // The main task keeps printing, so watch the extracted answer, not the whole pane
        while (Date.now() < deadline) {
          await sleep(pollMs, signal);
          const answer = extractOverlay(await capture(sessionId), q);
          if (answer !== last) {
            last = answer;
            stableSince = Date.now();
          } else if (answer && Date.now() - stableSince >= quietMs) break;
        }
      } finally {
        await tmux(["send-keys", "-t", sessionId, "Escape"]).catch(() => {});
      }
      if (!last) throw new Error("Couldn’t read the /btw answer from the Claude Code pane.");
      return last;
    },
  };
}
