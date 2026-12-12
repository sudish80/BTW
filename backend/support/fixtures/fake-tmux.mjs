#!/usr/bin/env node
// Pretends to be tmux with one Claude Code pane that is busy and shows a /btw overlay on request
import fs from "node:fs";
const file = process.env.FAKE_TMUX_STATE;
const args = process.argv.slice(2);
const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { open: false, q: "", typed: "" });
const write = (s) => fs.writeFileSync(file, JSON.stringify(s));
const cmd = args[0];
if (cmd === "list-panes") {
  console.log("%1\tshop\tclaude\t/home/dev/shop-api");
  console.log("%2\tmisc\tzsh\t/home/dev");
} else if (cmd === "capture-pane") {
  const s = read();
  let t = "● Editing src/app.ts\n● Running tests\n  esc to interrupt\n";
  if (s.open) {
    t = `● Editing src/app.ts\n\n ╭────────────────╮\n │ /btw ${s.q}\n │\n │ It uses Postgres for relational data.\n │ See db/schema.ts.\n ╰────────────────╯\n  Press Space, Enter, or Escape to dismiss\n  esc to interrupt\n`;
  }
  process.stdout.write(t);
} else if (cmd === "send-keys") {
  const s = read();
  if (args.includes("-l")) s.typed = args.at(-1);
  else if (args.at(-1) === "Enter") { s.open = true; s.q = s.typed.replace(/^\/btw /, ""); }
  else if (args.at(-1) === "Escape") s.open = false;
  write(s);
}
