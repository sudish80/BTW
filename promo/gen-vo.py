"""Generate voice-over WAVs with espeak-ng + proportional-word WebVTT subtitles."""
import subprocess, wave, os

LINES = [
    ("vo1", "Meet Voice BTW. Talk to your coding agent, while it works."),
    ("vo2", "Tap the mic and ask anything about your project. Hands-free, tap, or hold to talk."),
    ("vo3", "Pando answers out loud, in short speakable sentences. Code is skipped, file names are not read, and the agent's main task is never interrupted."),
    ("vo4", "Scan one QR code and connect in seconds. Phone to your computer, to OpenCode or Claude Code, through a tiny local backend. No cloud. Your code stays home."),
    ("vo5", "Native Android app, and a web prototype. Live streaming answers, session switching, history, and themes. Voice BTW. Talk while it codes."),
]

def ts(sec):
    m, s = divmod(sec, 60)
    return f"{int(m):02d}:{s:06.3f}"

os.makedirs("assets/vo", exist_ok=True)
for name, text in LINES:
    wav = f"assets/vo/{name}.wav"
    subprocess.run(["espeak-ng", "-v", "en-us+m3", "-s", "152", "-p", "42", "-w", wav, text], check=True)
    with wave.open(wav) as w:
        dur = w.getnframes() / w.getframerate()
    words = text.split()
    total_chars = sum(len(w) + 1 for w in words)
    cues = []
    acc = 0.0
    rendered = []
    for wd in words:
        rendered.append(f"<{ts(acc)}>{wd}")
        acc += dur * (len(wd) + 1) / total_chars
    vtt = "WEBVTT\n\n" + f"00:00.000 --> {ts(dur)}\n" + " ".join(rendered) + "\n"
    with open(f"assets/vo/{name}.vtt", "w") as f:
        f.write(vtt)
    print(f"{name}: {dur:.2f}s  {text[:50]}...")
