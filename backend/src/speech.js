import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { speakable } from "./text.js";

// "cmd arg {input} "quoted arg"" → argv (no shell, so request data can never inject commands)
export function splitArgs(cmd) {
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(cmd))) out.push(m[1] ?? m[2]);
  return out;
}

function run(argv, { stdin = "", timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const [bin, ...args] = argv;
    const p = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const t = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("speech_timeout"));
    }, timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (code) => {
      clearTimeout(t);
      code === 0 ? resolve(out) : reject(new Error(`exit ${code}: ${err.slice(-300)}`));
    });
    p.stdin.on("error", () => {});
    p.stdin.end(stdin);
  });
}

const cleanTranscript = (s) =>
  s.split("\n").map((l) => l.replace(/^\s*\[[^\]]*\]\s*/, "").trim()).filter(Boolean).join(" ").trim();

export async function transcribe(buf, { cmd, ext = "wav" }) {
  const dir = await mkdtemp(path.join(tmpdir(), "vbtw-stt-"));
  try {
    const input = path.join(dir, `in.${ext}`);
    await writeFile(input, buf);
    const out = await run(splitArgs(cmd).map((a) => a.replaceAll("{input}", input)));
    return cleanTranscript(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function synthesize(text, { cmd, speed = 1 }) {
  const dir = await mkdtemp(path.join(tmpdir(), "vbtw-tts-"));
  try {
    const output = path.join(dir, "out.wav");
    const scale = (1 / Math.min(2, Math.max(0.5, speed))).toFixed(2);
    const argv = splitArgs(cmd).map((a) => a.replaceAll("{output}", output).replaceAll("{length_scale}", scale));
    await run(argv, { stdin: speakable(text) });
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
