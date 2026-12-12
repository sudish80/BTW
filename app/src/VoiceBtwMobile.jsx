import { useEffect, useMemo, useRef, useState } from "react";
import { apiFromUrl } from "./api.js";

/*
 * Voice BTW – mobile app screen (React → Kotlin/Compose port notes)
 *
 * State model (maps to sealed classes / StateFlow):
 *   phase = idle | listening | review | thinking | speaking     (the voice turn)
 *   link  = working | done | buildError | offline               (OpenCode session status)
 *   mood  = none | happy | worried | sleepy | offline           (derived, drives Pando's face)
 *   sheet = null | history | settings                           (ModalBottomSheet)
 *
 * Live mode: open the app with ?backend=http://<computer-ip>:7777&token=<token> and it talks to the Voice BTW backend
 *   (src/api.js) instead of the demo data. Without those params it stays in demo mode.
 * Demo-only code (skipped in live mode):
 *   - DEMO answers, the 1.6 s "thinking" timer, tapping the status line to cycle `link`
 * React Bits ports (trimmed): ShinyText, GradientText, DecryptedText, SpotlightCard, ClickSpark
 * Agents: OpenCode and Claude Code (settings.agent) share the same /btw flow; only labels, sessions and the accent color change
 * Live transcript: startRecognition() streams partial words into `live` (final = solid, interim = dim); demo typing is the fallback
 * Platform hooks: speak()/stopSpeech() → TextToSpeech, buzz() → HapticFeedback, chime() → SoundPool,
 *   KineticText → per-word animated alpha / offset / Modifier.blur, Sheet → ModalBottomSheet
 */

// OpenCode dark theme (default) and light theme. Mascot colors live in M and never change.
const DARK = {
  bg: "#0a0a0a", panel: "#141414", element: "#1e1e1e", border: "#484848",
  text: "#eeeeee", muted: "#808080", link: "#fab283",
  primary: "#fab283", secondary: "#5c9cf5", success: "#7fd88f", error: "#e06c75",
  primaryHi: "#FFD6B8", primaryLo: "#E8946A", primaryEdge: "#A85F38",
  secondaryHi: "#A5C8FF", secondaryLo: "#3F78C9", secondaryEdge: "#274F8F",
  onKey: "#0a0a0a", shadow: "rgba(0,0,0,0.55)", scrim: "rgba(0,0,0,0.6)",
};
const LIGHT = {
  bg: "#ffffff", panel: "#fafafa", element: "#f0f0f0", border: "#c8c8c8",
  text: "#1a1a1a", muted: "#666666", link: "#2a62b8",
  primary: "#3b7dd8", secondary: "#7b5bb6", success: "#2f8a4a", error: "#d1383d",
  primaryHi: "#9CC3F4", primaryLo: "#2F68BA", primaryEdge: "#1D4684",
  secondaryHi: "#B9A3E6", secondaryLo: "#5E3F9A", secondaryEdge: "#3F2A70",
  onKey: "#ffffff", shadow: "rgba(0,0,0,0.2)", scrim: "rgba(0,0,0,0.35)",
};
const THEMES = { dark: DARK, light: LIGHT };

// Coding agents the app can talk to. Claude Code gets its own terracotta accent; everything else stays.
const AGENTS = {
  opencode: { label: "opencode", name: "OpenCode" },
  claude: { label: "claude code", name: "Claude Code" },
};
const CLAUDE_ACCENT = {
  dark: { primary: "#D97757", link: "#E8906F", primaryHi: "#F2B49C", primaryLo: "#B85C3E", primaryEdge: "#8A4029" },
  light: { primary: "#B9572F", link: "#9A4426", primaryHi: "#E3A184", primaryLo: "#9A4426", primaryEdge: "#6E2F18" },
};
const themeFor = (mode, agent) => ({ ...THEMES[mode], ...(agent === "claude" ? CLAUDE_ACCENT[mode] : {}) });

// Mascot keeps its own leopard-panda colors
const M = {
  ink: "#2B2118",
  gold: "#EFB53F",
  teal: "#1E7F61",
  cream: "#FFF8EA",
  pink: "#E8707A",
  earRim: "#6B5A47",
  live: "#7FD88F",
};

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Roboto Mono', monospace";

const DEFAULTS = { agent: "opencode", theme: "dark", speed: 1, voice: "warm", input: "tap", review: true, sound: true, haptics: true, session: 0 };

const SESSIONS = {
  opencode: [
    { name: "e-commerce-app", note: "working" },
    { name: "docs-site", note: "idle" },
    { name: "mobile-api", note: "working" },
  ],
  claude: [
    { name: "shop-api", note: "working" },
    { name: "landing-page", note: "idle" },
    { name: "mobile-app", note: "working" },
  ],
};

// Backticks mark code or file names: shown as chips, never read aloud
const DEMO = [
  { q: "Why did you choose PostgreSQL?", a: "Your app has relational data: users, products and orders. I set the tables up in `db/schema.ts` so those links stay easy to manage as the shop grows." },
  { q: "What are you changing right now?", a: "I’m wiring login into the checkout flow. Right now I’m editing `auth/session.ts` so a signed-in cart survives a refresh." },
  { q: "Could this slow the app down?", a: "Not at this size. The one risk is the orders list, so I added an index in `db/indexes.ts` and I’ll paginate it next." },
];
const PAST = [
  { id: -1, q: "Why this library for payments?", a: "Its docs cover refunds and webhooks, and I can test everything with `payments/stripe.ts` in sandbox mode." },
  { id: -2, q: "Are you using local storage?", a: "No. Sessions live in the database, and only a small token stays in the browser." },
];
// One-tap starters shown while idle (live mode sends them to the selected session)
const SUGGESTIONS = ["What are you working on right now?", "What did you just change?", "Anything I should worry about?"];

const LINKS = {
  working: ["{a} is coding", "success"],
  idle: ["{a} is idle", "muted"],
  done: ["task finished", "success"],
  buildError: ["build failed", "error"],
  offline: ["{a} offline", "muted"],
};
const LINK_ORDER = ["working", "idle", "done", "buildError", "offline"];
const IDLE_HINT = {
  working: "Ask me anything about your project.",
  idle: "Ask me anything about your project.",
  done: "{A} finished the task. Ask me what changed.",
  buildError: "The build failed. Ask me what went wrong.",
  offline: "Can’t reach {A}. Check that it’s running on your computer.",
};
const STATUS = { idle: "waiting", listening: "listening", review: "reviewing", thinking: "thinking", speaking: "speaking" };
const MOOD_STATUS = { offline: "offline", sleepy: "dozing", happy: "celebrating", worried: "worried", none: "waiting" };

const labelFor = (phase, input) =>
  phase === "idle" ? (input === "hold" ? "Hold to ask" : "Tap to ask")
  : phase === "listening" ? (input === "hold" ? "Release to send" : input === "handsfree" ? "Listening, sends on its own" : "Tap to send")
  : phase === "thinking" ? "Cancel question"
  : "Tap to stop";

// ---- text helpers: code never reaches the speaker ----
const tokens = (t) =>
  t.split(/(`[^`]+`)/).filter(Boolean).flatMap((p) =>
    p.startsWith("`") ? [{ code: true, v: p.slice(1, -1) }] : p.split(" ").filter(Boolean).map((v) => ({ code: false, v }))
  );
// File names become "that file"; other code words are read as plain words
const toSpeech = (t) => t.replace(/`([^`]+)`/g, (_, c) => (/\/|\.\w{1,5}$/.test(c) ? "that file" : c));

// ---- platform feedback (all guarded, so a missing API never breaks the screen) ----
let audioCtx;
function chime(freqs) {
  try {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    audioCtx = audioCtx || new A();
    freqs.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      const t = audioCtx.currentTime + i * 0.09;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.3);
    });
  } catch (e) {}
}
const buzz = (ms) => {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
};
function speak(text, { speed, voice }, onEnd) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(toSpeech(text));
    u.rate = speed;
    u.pitch = voice === "bright" ? 1.25 : 0.95;
    u.onend = onEnd;
    synth.speak(u);
  } catch (e) {}
}
const stopSpeech = () => {
  try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
};

const recognitionSupported = () => {
  try { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); } catch (e) { return false; }
};

// Live speech-to-text: partial words stream in while you talk.
// Kotlin: SpeechRecognizer with EXTRA_PARTIAL_RESULTS (or whisper.cpp chunks) → onPartialResults.
function startRecognition({ onResult, onError, onEnd }) {
  try {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = navigator.language || "en-US";
    r.onresult = (e) => {
      let fin = "";
      let tmp = "";
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript;
        else tmp += e.results[i][0].transcript;
      }
      onResult(fin, tmp);
    };
    r.onerror = onError;
    r.onend = onEnd;
    r.start();
    return r;
  } catch (e) {
    return null;
  }
}

function Mascot({ phase: rawPhase, mood = "none", rim = "#fab283" }) {
  const phase = rawPhase === "review" ? "idle" : rawPhase;
  const listening = phase === "listening";
  const thinking = phase === "thinking";
  const speaking = phase === "speaking";
  const offline = mood === "offline";
  const sleepy = mood === "sleepy";
  const worried = mood === "worried";
  const happy = mood === "happy";
  const eyes = happy ? "happy" : offline || sleepy ? "closed" : "open";
  const mouth = offline ? "frown" : speaking ? "talk" : happy ? "big" : worried ? "wavy" : sleepy || thinking ? "o" : "smile";
  const eyeR = listening ? 10.5 : 9;
  const pupilX = thinking ? 3 : 0;
  const pupilY = thinking ? 114 : 120;
  const earLift = listening ? -6 : offline ? 6 : sleepy ? 4 : 0;
  // pose = held posture with a springy overshoot, headAnim = continuous motion on top of it
  const pose = offline
    ? "rotate(-3deg) translateY(8px)"
    : sleepy
    ? "rotate(5deg) translateY(6px)"
    : worried
    ? "rotate(-3deg)"
    : { idle: "rotate(0deg)", listening: "rotate(7deg) translateY(-3px)", thinking: "rotate(-6deg) translateY(-2px)", speaking: "rotate(0deg)" }[phase];
  const headAnim = happy
    ? "vb-hop 520ms ease-out 3"
    : sleepy
    ? "vb-snooze 4200ms ease-in-out infinite"
    : offline
    ? "none"
    : worried
    ? "vb-shiver 260ms linear infinite alternate"
    : phase === "idle"
    ? "vb-head-idle 5200ms ease-in-out infinite"
    : phase === "speaking"
    ? "vb-nod 460ms ease-in-out infinite alternate"
    : phase === "thinking"
    ? "vb-head-think 2600ms ease-in-out infinite"
    : "none";
  return (
    <svg
      viewBox="0 0 240 300"
      width="230"
      height="288"
      role="img"
      aria-label={`Pando the mascot, ${mood === "none" ? phase : mood}`}
      style={{ animation: "vb-sway 7000ms ease-in-out infinite", transformOrigin: "50% 92%" }}
    >
      <defs>
        {/* 3D look = light from the top-left: lit gradients + dark vignette + specular + rim */}
        <radialGradient id="vbFur" cx="38%" cy="24%" r="85%">
          <stop offset="0%" stopColor="#FFDD83" />
          <stop offset="45%" stopColor="#EFB53F" />
          <stop offset="100%" stopColor="#C48020" />
        </radialGradient>
        <radialGradient id="vbShade" cx="45%" cy="35%" r="75%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
        <radialGradient id="vbMuzzle" cx="42%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#F3E7CC" />
          <stop offset="100%" stopColor="#D5C29A" />
        </radialGradient>
        <radialGradient id="vbInk" cx="35%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#5E4D3F" />
          <stop offset="60%" stopColor="#2B2118" />
          <stop offset="100%" stopColor="#120E0A" />
        </radialGradient>
        <linearGradient id="vbTeal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35BE93" />
          <stop offset="55%" stopColor="#1E7F61" />
          <stop offset="100%" stopColor="#134F3B" />
        </linearGradient>
        <radialGradient id="vbPed" cx="50%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#3A3A3A" />
          <stop offset="100%" stopColor="#161616" />
        </radialGradient>
      </defs>

      {/* pedestal (static) */}
      <ellipse cx="120" cy="290" rx="104" ry="10" fill="#000" opacity="0.55" />
      <ellipse cx="120" cy="283" rx="100" ry="14" fill="url(#vbPed)" stroke={rim} strokeWidth="2" />
      <ellipse cx="120" cy="283" rx="82" ry="10" fill="none" stroke={rim} strokeWidth="1" opacity="0.3" />
      <ellipse cx="120" cy="281" rx="74" ry="8" fill="#000" opacity="0.5" style={{ transformOrigin: "120px 281px", animation: "vb-shadow 3200ms ease-in-out infinite" }} />

      <g style={{ animation: "vb-bob 3200ms ease-in-out infinite" }}>
        {/* body: gold leopard torso, panda arms and belly */}
        <g style={{ transformOrigin: "120px 276px", animation: "vb-breathe 3400ms ease-in-out infinite" }}>
        <path d="M40 274 Q46 210 120 206 Q194 210 200 274 Q120 292 40 274Z" fill="url(#vbFur)" />
        <path d="M40 274 Q46 210 120 206 Q194 210 200 274 Q120 292 40 274Z" fill="url(#vbShade)" />
        <ellipse cx="120" cy="252" rx="36" ry="28" fill="url(#vbMuzzle)" />
        <g style={{ transformOrigin: "62px 220px", animation: speaking ? "vb-gesture-l 900ms ease-in-out infinite alternate" : "none" }}>
          <ellipse cx="50" cy="246" rx="20" ry="34" transform="rotate(14 50 246)" fill="url(#vbInk)" />
        </g>
        <g style={{ transformOrigin: "178px 220px", animation: speaking ? "vb-gesture-r 760ms ease-in-out infinite alternate" : "none" }}>
          <ellipse cx="190" cy="246" rx="20" ry="34" transform="rotate(-14 190 246)" fill="url(#vbInk)" />
        </g>
        <ellipse cx="120" cy="209" rx="66" ry="12" fill="#000" opacity="0.28" />
        </g>

        <g style={{ transformOrigin: "120px 210px", transform: pose, transition: "transform 520ms cubic-bezier(0.3, 1.5, 0.5, 1)" }}>
        <g style={{ transformOrigin: "120px 210px", animation: headAnim }}>
        {/* ears */}
        <g transform={`translate(0 ${earLift})`}>
          <g style={{ transformOrigin: "58px 70px", animation: "vb-twitch 5400ms ease-in-out infinite" }}>
          <circle cx="58" cy="52" r="32" fill="url(#vbInk)" stroke={M.earRim} strokeWidth="3" />
          <circle cx="58" cy="52" r="15" fill="#E0A233" />
          <ellipse cx="53" cy="46" rx="6" ry="3.5" fill="#fff" opacity="0.3" />
          </g>
          <circle cx="182" cy="52" r="32" fill="url(#vbInk)" stroke={M.earRim} strokeWidth="3" />
          <circle cx="182" cy="52" r="15" fill="#E0A233" />
          <ellipse cx="177" cy="46" rx="6" ry="3.5" fill="#fff" opacity="0.3" />
        </g>

        {/* head */}
        <ellipse cx="120" cy="128" rx="100" ry="88" fill="url(#vbFur)" />
        <ellipse cx="120" cy="128" rx="100" ry="88" fill="url(#vbShade)" />
        <ellipse cx="120" cy="152" rx="70" ry="54" fill="url(#vbMuzzle)" />
        <ellipse cx="92" cy="52" rx="36" ry="13" transform="rotate(-18 92 52)" fill="#fff" opacity="0.24" />
        <path d="M214 100 Q227 140 200 186" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.18" />

        {/* panda eye patches + glossy eyes */}
        <ellipse cx="84" cy="122" rx="22" ry="28" transform="rotate(20 84 122)" fill="url(#vbInk)" />
        <ellipse cx="156" cy="122" rx="22" ry="28" transform="rotate(-20 156 122)" fill="url(#vbInk)" />
        {eyes === "open" && (
          <g style={{ transformOrigin: "120px 119px", animation: "vb-blink 4500ms infinite" }}>
            <circle cx="86" cy="119" r={eyeR} fill={M.cream} />
            <circle cx="154" cy="119" r={eyeR} fill={M.cream} />
            <g style={{ transform: `translate(${pupilX}px, ${pupilY - 120}px)`, transition: "transform 420ms cubic-bezier(0.3, 1.5, 0.5, 1)" }}>
              <g style={{ animation: phase === "idle" ? "vb-look 6400ms ease-in-out infinite" : "none" }}>
                <circle cx="88" cy="120" r="5.5" fill={M.ink} />
                <circle cx="90" cy="117.5" r="2.4" fill="#fff" />
                <circle cx="86" cy="122.5" r="1.1" fill="#fff" opacity="0.7" />
                <circle cx="152" cy="120" r="5.5" fill={M.ink} />
                <circle cx="154" cy="117.5" r="2.4" fill="#fff" />
                <circle cx="150" cy="122.5" r="1.1" fill="#fff" opacity="0.7" />
              </g>
            </g>
          </g>
        )}
        {eyes === "happy" && (
          <g fill="none" stroke={M.cream} strokeWidth="5" strokeLinecap="round">
            <path d="M74 122 Q86 108 98 122" />
            <path d="M142 122 Q154 108 166 122" />
          </g>
        )}
        {eyes === "closed" && (
          <g fill="none" stroke={M.cream} strokeWidth="4.5" strokeLinecap="round">
            <path d="M76 120 Q86 127 96 120" />
            <path d="M144 120 Q154 127 164 120" />
          </g>
        )}
        {worried && (
          <g stroke={M.ink} strokeWidth="4.5" strokeLinecap="round">
            <path d="M62 92 L96 80" />
            <path d="M144 80 L178 92" />
          </g>
        )}

        {/* cheeks, nose */}
        <ellipse cx="64" cy="162" rx="11" ry="7" fill={M.pink} opacity="0.4" />
        <ellipse cx="176" cy="162" rx="11" ry="7" fill={M.pink} opacity="0.4" />
        <path d="M107 148 Q120 139 133 148 Q127 161 120 161 Q113 161 107 148Z" fill="url(#vbInk)" />
        <ellipse cx="114" cy="146" rx="5" ry="2.2" fill="#fff" opacity="0.55" />
        <path d="M120 161V171" stroke={M.ink} strokeWidth="4" strokeLinecap="round" />

        {/* mouth */}
        {mouth === "talk" && (
          <g style={{ transformOrigin: "120px 172px", animation: "vb-talk 380ms ease-in-out infinite alternate" }}>
            <path d="M102 172 Q120 208 138 172 Q120 179 102 172Z" fill={M.ink} />
            <ellipse cx="120" cy="190" rx="11" ry="6" fill={M.pink} />
          </g>
        )}
        {mouth === "o" && <ellipse cx="120" cy="178" rx="5" ry="6.5" fill={M.ink} />}
        {mouth === "smile" && <path d="M102 173 Q120 190 138 173" fill="none" stroke={M.ink} strokeWidth="4" strokeLinecap="round" />}
        {mouth === "big" && (
          <g>
            <path d="M100 172 Q120 206 140 172Z" fill={M.ink} />
            <ellipse cx="120" cy="188" rx="10" ry="5" fill={M.pink} />
          </g>
        )}
        {mouth === "wavy" && <path d="M104 182 Q112 174 120 182 T136 182" fill="none" stroke={M.ink} strokeWidth="4" strokeLinecap="round" />}
        {mouth === "frown" && <path d="M104 184 Q120 170 136 184" fill="none" stroke={M.ink} strokeWidth="4" strokeLinecap="round" />}

        {/* reactions: sparkles (done), sweat drop (build error), z's (sleepy) */}
        {happy &&
          [[28, 70, 9, 0], [212, 64, 11, 200], [120, 16, 8, 400]].map(([x, y, r, d]) => (
            <path key={x} d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`} fill="#FFC83D" style={{ transformOrigin: `${x}px ${y}px`, animation: `vb-sparkle 900ms ease-in-out ${d}ms infinite alternate` }} />
          ))}
        {worried && <path d="M196 84 Q204 98 196 104 Q188 98 196 84Z" fill="#8EC5FF" style={{ animation: "vb-drip 1400ms ease-in infinite" }} />}
        {sleepy && (
          <g fill="#8EC5FF" fontFamily="ui-monospace, Menlo, monospace" fontWeight="700">
            <text x="176" y="70" fontSize="20" style={{ animation: "vb-zzz 2400ms ease-out infinite" }}>z</text>
            <text x="194" y="50" fontSize="14" style={{ animation: "vb-zzz 2400ms ease-out 1200ms infinite" }}>z</text>
          </g>
        )}

        {/* headset */}
        <path d="M22 118 Q120 -22 218 118" fill="none" stroke={M.teal} strokeWidth="7" strokeLinecap="round" />
        <path d="M40 92 Q120 -4 200 92" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
        <rect x="8" y="106" width="26" height="46" rx="11" fill="url(#vbTeal)" />
        <rect x="206" y="106" width="26" height="46" rx="11" fill="url(#vbTeal)" />
        <rect x="13" y="112" width="5" height="26" rx="2.5" fill="#fff" opacity="0.3" />
        <rect x="211" y="112" width="5" height="26" rx="2.5" fill="#fff" opacity="0.3" />
        <path d="M20 150 Q26 200 82 198" fill="none" stroke={M.teal} strokeWidth="4" strokeLinecap="round" />
        {listening && <circle cx="86" cy="198" r="12" fill={M.live} opacity="0.35" style={{ animation: "vb-pulse 700ms ease-in-out infinite alternate" }} />}
        <circle cx="86" cy="198" r="6" fill={offline ? "#E06C75" : listening ? M.live : M.teal} />
        <circle cx="84" cy="196" r="1.8" fill="#fff" opacity="0.6" />
        </g>
        </g>
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// React Bits components (reactbits.dev, DavidHDev/react-bits), trimmed ports.
// Same behavior and prop names as the originals for the options used here;
// hover/view triggers, glow, extra shapes and the `motion` dependency are left out.
// Kotlin: ShinyText/GradientText → TextStyle(brush) with an animated offset,
//         DecryptedText → a state-driven String, SpotlightCard → drawBehind radialGradient at the touch point,
//         ClickSpark → Canvas + Animatable bursts.
// ---------------------------------------------------------------------------
const reducedMotion = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
};

// ShinyText: a highlight band sweeps across the text
function ShinyText({ children, color = "#b5b5b5", shineColor = "#ffffff", speed = 2, delay = 0, angle = 120, shineWidth = 40, direction = "left", style }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    const half = shineWidth / 2;
    const sign = direction === "right" ? 1 : -1;
    const from = sign > 0 ? -half : 100 + half;
    const to = sign > 0 ? 100 + half : -half;
    const ease = (t) => 0.5 - Math.cos(Math.PI * t) / 2; // "smooth" easing from the original
    const sweep = speed * 1000;
    const start = performance.now();
    let raf = 0;
    const tick = (now) => {
      const t = ((now - start) % (sweep + delay * 1000)) / sweep;
      const pos = from + (to - from) * ease(Math.min(t, 1));
      el.style.backgroundImage =
        t > 1
          ? `linear-gradient(${color}, ${color})`
          : `linear-gradient(${angle}deg, ${color} 0%, ${color} ${pos - half}%, ${shineColor} ${pos}%, ${color} ${pos + half}%, ${color} 100%)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [color, shineColor, speed, delay, angle, shineWidth, direction]);
  return (
    <span ref={ref} style={{ display: "inline-block", backgroundImage: `linear-gradient(${color}, ${color})`, backgroundRepeat: "no-repeat", backgroundSize: "100% 100%", WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", ...style }}>
      {children}
    </span>
  );
}

// GradientText: colors slide through the text
function GradientText({ colors, speed = 4, children, style }) {
  return (
    <span style={{ display: "inline-block", backgroundImage: `linear-gradient(90deg, ${[...colors, colors[0]].join(", ")})`, backgroundSize: "300% 100%", WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", animation: `vb-gradient ${speed}s linear infinite`, ...style }}>
      {children}
    </span>
  );
}

// DecryptedText: characters scramble, then lock in one by one (sequential reveal)
const SCRAMBLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@#$%^&*()_+";
function DecryptedText({ text, speed = 40 }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (reducedMotion()) { setOut(text); return; }
    let i = 0;
    const id = setInterval(() => {
      const locked = Math.floor(i / 2);
      setOut(text.split("").map((ch, k) => (ch === " " || k < locked ? ch : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)])).join(""));
      if (locked >= text.length) { clearInterval(id); setOut(text); }
      i++;
    }, speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return (
    <span aria-label={text}>
      <span aria-hidden="true">{out}</span>
    </span>
  );
}

// SpotlightCard: a soft light follows the finger / pointer across the card
function SpotlightCard({ color = "rgba(255,255,255,0.12)", size = 240, style, children, ...rest }) {
  const [pt, setPt] = useState({ x: 0, y: 0, on: false });
  const move = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    setPt({ x: e.clientX - b.left, y: e.clientY - b.top, on: true });
  };
  const off = () => setPt((v) => ({ ...v, on: false }));
  return (
    <div {...rest} onPointerMove={move} onPointerDown={move} onPointerLeave={off} onPointerCancel={off} style={{ position: "relative", isolation: "isolate", overflow: "hidden", ...style }}>
      <span aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: -1, pointerEvents: "none", opacity: pt.on ? 1 : 0, transition: "opacity 300ms", background: `radial-gradient(${size}px circle at ${pt.x}px ${pt.y}px, ${color}, transparent 70%)` }} />
      {children}
    </div>
  );
}

// ClickSpark: a burst of sparks wherever you tap (wraps the whole screen)
function ClickSpark({ color = "#ffffff", size = 14, radius = 30, count = 8, width = 2, duration = 500, style, children }) {
  const root = useRef(null);
  const cvs = useRef(null);
  useEffect(() => {
    const r = root.current;
    const c = cvs.current;
    if (!r || !c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return; // canvas unavailable: skip the sparks, keep the app
    const bursts = [];
    let raf = 0;
    const fit = () => {
      const b = r.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      c.width = b.width * d;
      c.height = b.height * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(r);
    const frame = (now) => {
      raf = 0;
      const b = r.getBoundingClientRect();
      ctx.clearRect(0, 0, b.width, b.height);
      for (let i = bursts.length - 1; i >= 0; i--) {
        const s = bursts[i];
        const p = (now - s.t) / duration;
        if (p >= 1) { bursts.splice(i, 1); continue; }
        const e = 1 - Math.pow(1 - p, 3); // ease-out
        const len = size * Math.pow(1 - p, 1.6);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.globalAlpha = 1 - p * p;
        for (let k = 0; k < count; k++) {
          const a = (2 * Math.PI * k) / count + s.j;
          const d = radius * e;
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d);
          ctx.lineTo(s.x + Math.cos(a) * (d + len), s.y + Math.sin(a) * (d + len));
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (bursts.length) raf = requestAnimationFrame(frame);
    };
    const down = (ev) => {
      if (reducedMotion()) return;
      const b = r.getBoundingClientRect();
      bursts.push({ x: ev.clientX - b.left, y: ev.clientY - b.top, t: performance.now(), j: Math.random() * 0.5 });
      if (bursts.length > 32) bursts.shift();
      if (!raf) raf = requestAnimationFrame(frame);
    };
    r.addEventListener("pointerdown", down);
    return () => {
      r.removeEventListener("pointerdown", down);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [color, size, radius, count, width, duration]);
  return (
    <div ref={root} style={{ position: "relative", ...style }}>
      {children}
      <canvas ref={cvs} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 30 }} />
    </div>
  );
}

// Words pop in as you speak: confirmed words are solid, the word still being heard is dimmed
function LiveText({ C, live }) {
  const words = [
    ...live.final.split(" ").filter(Boolean).map((w) => [w, true]),
    ...live.interim.split(" ").filter(Boolean).map((w) => [w, false]),
  ];
  return (
    <span>
      {words.length === 0 && <span style={{ color: C.muted }}>say something… </span>}
      {words.map(([w, done], i) => (
        <span key={i}>
          <span style={{ display: "inline-block", color: done ? C.text : C.muted, transition: "color 200ms", animation: "vb-word 240ms ease-out both" }}>{w}</span>{" "}
        </span>
      ))}
      <span style={{ color: C.link, animation: "vb-caret 800ms steps(1) infinite" }}>|</span>
    </span>
  );
}

function Chip({ C, children }) {
  return (
    <span style={{ display: "inline-block", padding: "0 6px", borderRadius: 7, background: C.element, border: `1px solid ${C.border}`, color: C.link, fontSize: "0.86em", lineHeight: 1.45 }}>
      {children}
    </span>
  );
}

function Inline({ C, text }) {
  return (
    <span>
      {tokens(text).map((t, i) => (
        <span key={i}>{t.code ? <Chip C={C}>{t.v}</Chip> : t.v} </span>
      ))}
    </span>
  );
}

// Kinetic blur reveal: each word streaks in from the left, blurred and stretched, then snaps sharp.
function KineticText({ C, text, stepMs = 80, cap = Infinity }) {
  return (
    <span>
      {tokens(text).map((t, i) => (
        <span key={i}>
          <span style={{ display: "inline-block", animation: `vb-kinetic 560ms cubic-bezier(0.2, 0.7, 0.2, 1) ${Math.min(i * stepMs, cap)}ms both` }}>
            {t.code ? <Chip C={C}>{t.v}</Chip> : t.v}
          </span>{" "}
        </span>
      ))}
    </span>
  );
}

// Cross-fade + rise whenever the content under it is swapped
function Swap({ children }) {
  return <span style={{ display: "inline-flex", animation: "vb-swap 320ms ease-out both" }}>{children}</span>;
}

function Wave({ color }) {
  const bars = [10, 22, 14, 30, 18, 34, 20, 12, 28, 16, 32, 18, 10];
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, height: 40 }} aria-hidden="true">
      {bars.map((h, i) => (
        <span key={i} style={{ width: 5, height: h, borderRadius: 3, background: color, animation: `vb-wave 900ms ease-in-out ${i * 70}ms infinite alternate` }} />
      ))}
    </div>
  );
}

function Icon({ size = 20, fill = false, children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
const MicIcon = ({ size }) => (
  <Icon size={size}><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Icon>
);
const StopIcon = ({ size }) => (
  <Icon size={size} fill><rect x="6" y="6" width="12" height="12" rx="2.5" /></Icon>
);
const HistoryIcon = () => (
  <Icon><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2" /></Icon>
);
const SettingsIcon = () => (
  <Icon><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></Icon>
);
const ReplayIcon = () => (
  <Icon><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /></Icon>
);
const PlayIcon = ({ size }) => (
  <Icon size={size} fill><path d="M7 4l13 8-13 8z" /></Icon>
);
const CopyIcon = ({ size }) => (
  <Icon size={size}><rect x="9" y="9" width="11" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Icon>
);
const CheckIcon = ({ size }) => (
  <Icon size={size}><path d="M4 12.5l5 5L20 6.5" /></Icon>
);
const KeyboardIcon = ({ size }) => (
  <Icon size={size}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14.5h10" /></Icon>
);

function IconBtn({ C, label, onClick, children }) {
  return (
    <button aria-label={label} onClick={onClick} style={{ width: 44, height: 44, borderRadius: 10, border: `1px solid ${C.border}`, background: "transparent", color: C.text, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
      {children}
    </button>
  );
}

// Small pill action (Replay / Copy / Try again …) used inside the answer card and sheets
function GhostBtn({ C, label, onClick, children }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      style={{
        display: "inline-flex", alignItems: "center", gap: 7, minHeight: 38, padding: "0 14px", borderRadius: 999,
        border: `1px solid ${C.border}`, background: C.element, color: C.text, font: `500 13px ${MONO}`, cursor: "pointer",
        transition: "border-color 150ms, color 150ms, transform 80ms",
      }}
    >
      {children}
    </button>
  );
}

// Raised 3D key: lit top, dark lower edge, drop shadow; sinks when pressed
function Key({ C, kind = "primary", round = false, w, h = 56, dim = false, label, onClick, onDown, onUp, children }) {
  const [down, setDown] = useState(false);
  const k =
    kind === "neutral" ? { hi: C.element, mid: C.element, lo: C.panel, edge: C.border, fg: C.text }
    : kind === "secondary" ? { hi: C.secondaryHi, mid: C.secondary, lo: C.secondaryLo, edge: C.secondaryEdge, fg: C.onKey }
    : { hi: C.primaryHi, mid: C.primary, lo: C.primaryLo, edge: C.primaryEdge, fg: C.onKey };
  const release = () => { if (down) { setDown(false); if (onUp) onUp(); } };
  return (
    <button
      aria-label={label}
      onClick={onClick}
      onPointerDown={() => { setDown(true); if (onDown) onDown(); }}
      onPointerUp={release}
      onPointerLeave={release}
      style={{
        width: w, height: h, borderRadius: round ? h / 2 : 14, border: 0, position: "relative",
        opacity: dim ? 0.5 : 1, color: k.fg, font: `600 16px ${MONO}`, cursor: "pointer",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: `linear-gradient(180deg, ${k.hi}, ${k.mid} 45%, ${k.lo})`,
        transform: down ? "translateY(5px)" : "translateY(0)",
        transition: "transform 80ms, box-shadow 80ms",
        boxShadow: `${down ? "0 1px 0" : "0 6px 0"} ${k.edge}, 0 ${down ? 6 : 14}px 22px ${C.shadow}, inset 0 2px 0 rgba(255,255,255,0.4)`,
      }}
    >
      {children}
    </button>
  );
}

function Sheet({ C, title, onClose, children }) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 10 }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: C.scrim, animation: "vb-fade 200ms both" }} />
      <div
        role="dialog"
        aria-label={title}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "80%", overflowY: "auto", boxSizing: "border-box", padding: "16px 20px 28px", background: C.panel, borderTop: `2px solid ${C.border}`, borderRadius: "16px 16px 0 0", boxShadow: `0 -10px 30px ${C.shadow}`, animation: "vb-sheet 320ms cubic-bezier(0.2, 1, 0.3, 1) both" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ font: `700 18px ${MONO}` }}>{title}</div>
          <button onClick={onClose} aria-label="Close" style={{ minWidth: 44, minHeight: 44, background: "transparent", border: 0, color: C.muted, font: `500 14px ${MONO}`, cursor: "pointer" }}>close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Sec({ C, title, children }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 13, color: C.muted, marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}

function Seg({ C, value, options, onChange }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map(([v, l]) => (
        <button key={String(v)} onClick={() => onChange(v)} aria-pressed={value === v} style={{ minHeight: 44, padding: "0 14px", borderRadius: 8, cursor: "pointer", border: `1px solid ${value === v ? C.primary : C.border}`, background: value === v ? C.element : "transparent", color: value === v ? C.link : C.text, font: `500 14px ${MONO}` }}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Toggle({ C, on, onChange, label }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", minHeight: 48, padding: 0, background: "transparent", border: 0, color: C.text, font: `500 15px ${MONO}`, cursor: "pointer" }}>
      {label}
      <span style={{ position: "relative", width: 46, height: 26, borderRadius: 13, background: on ? C.primary : C.border, transition: "background 150ms" }}>
        <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: 10, background: on ? C.onKey : C.muted, transition: "left 150ms" }} />
      </span>
    </button>
  );
}

const loadStored = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v && typeof v === "object" ? v : null;
  } catch (e) { return null; }
};

export default function VoiceBtwMobile() {
  const api = useMemo(() => apiFromUrl(), []);
  // Settings (theme, speed, session, …) survive a reload instead of resetting to defaults
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...(loadStored("voice-btw-settings") || {}) }));
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  useEffect(() => {
    try { localStorage.setItem("voice-btw-settings", JSON.stringify(settings)); } catch (e) {}
  }, [settings]);
  const C = themeFor(settings.theme, settings.agent);
  const agent = AGENTS[settings.agent];
  const fill = (t) => t.replace("{a}", agent.label).replace("{A}", agent.name);

  const [phase, setPhase] = useState(api ? "idle" : "speaking");
  const [link, setLink] = useState(api ? "idle" : "working");
  const [cur, setCur] = useState(api ? { q: "", a: "" } : DEMO[0]);
  const [draft, setDraft] = useState("");
  const [turn, setTurn] = useState(0);
  const [history, setHistory] = useState(() => {
    const stored = loadStored("voice-btw-history");
    if (Array.isArray(stored)) return stored;
    return api ? [] : [{ id: 0, ...DEMO[0] }, ...PAST];
  });
  useEffect(() => {
    try { localStorage.setItem("voice-btw-history", JSON.stringify(history.slice(0, 30))); } catch (e) {}
  }, [history]);
  const [histQuery, setHistQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [thinkSecs, setThinkSecs] = useState(0);
  const [queuePos, setQueuePos] = useState(0);
  const [sheet, setSheet] = useState(null);
  const [celebrate, setCelebrate] = useState(false);
  const [drowsy, setDrowsy] = useState(false);
  const spk = useRef(0);
  const [live, setLive] = useState({ final: "", interim: "" });
  const [sim, setSim] = useState(false); // true when the device has no live recognizer (demo typing instead)
  const rec = useRef(null);
  const finishRef = useRef(null);
  const phaseRef = useRef(phase);
  const sheetRef = useRef(null);
  const liveRef = useRef(live);
  const [liveSessions, setLiveSessions] = useState(null); // sessions reported by the backend
  const [lastError, setLastError] = useState("");
  const reqRef = useRef(null); // requestId of the question in flight
  const idRef = useRef(null); // server id of that question (for cancel)
  const qRef = useRef("");
  const textRef = useRef("");
  const handlerRef = useRef(null);

  const heard = DEMO[(turn + 1) % DEMO.length];
  const sessionList = liveSessions || SESSIONS[settings.agent];
  const session = sessionList[settings.session] || sessionList[0];
  // Live sessions carry `link`; demo sessions carry `note` — both mean the same state here
  const linkOf = (s) => (s && LINKS[s.link || s.note] ? s.link || s.note : "idle");
  const toneOf = (s) => LINKS[linkOf(s)][1];
  const mood = link === "offline" ? "offline" : link === "buildError" ? "worried" : celebrate ? "happy" : drowsy && phase === "idle" ? "sleepy" : "none";

  const fb = (ms, notes) => {
    if (settings.haptics && ms) buzz(ms);
    if (settings.sound && notes) chime(notes);
  };
  const say = (text) => {
    const id = ++spk.current;
    speak(text, settings, () => { if (id === spk.current) setPhase((p) => (p === "speaking" ? "idle" : p)); });
  };
  const hush = () => { spk.current++; stopSpeech(); };

  const stopRec = () => {
    try { if (rec.current) { rec.current.onend = null; rec.current.stop(); } } catch (e) {}
    rec.current = null;
  };
  const failToReview = (msg) => {
    stopRec();
    const said = `${liveRef.current.final} ${liveRef.current.interim}`.trim();
    setDraft(said);
    if (msg) setLastError(msg);
    setPhase("review");
  };

  const startListening = () => {
    hush();
    fb(10, [880]);
    setLastError("");
    setLive({ final: "", interim: "" });
    setSim(false);
    // Browsers only allow mic speech recognition in a secure context (HTTPS or localhost),
    // and some (Firefox) have no SpeechRecognition at all. On a phone over plain HTTP the mic
    // is blocked outright — go straight to typing with an explanation instead of a dead screen.
    // (Demo mode falls through to the simulated typer below.)
    if (api && (!window.isSecureContext || !recognitionSupported())) {
      failToReview("Microphone isn’t available in this browser — mic access needs HTTPS or localhost. Type your question instead.");
      return;
    }
    setPhase("listening");
    rec.current = startRecognition({
      onResult: (f, t) => setLive({ final: f, interim: t }),
      onError: () => {
        if (api) failToReview("The microphone stopped (permission or network?). Check it and try again, or type your question.");
        else { stopRec(); setSim(true); }
      },
      onEnd: () => { if (phaseRef.current === "listening" && settings.input === "handsfree" && finishRef.current) finishRef.current(); },
    });
    if (!rec.current) {
      if (api) failToReview("Microphone isn’t available in this browser — mic access needs HTTPS or localhost. Type your question instead.");
      else setSim(true);
    }
  };
  const send = (q) => {
    const text = q.trim();
    setLastError("");
    qRef.current = text;
    setQueuePos(0);
    setCopied(false);
    if (api) {
      if (!text || !session) { setPhase("idle"); return; }
      const requestId = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
      reqRef.current = requestId;
      idRef.current = null;
      textRef.current = "";
      setLastError("");
      setCur({ id: requestId, q: text, a: "" });
      setPhase("thinking");
      api.btw(session.id, text, requestId).then((r) => { idRef.current = r.id; setQueuePos(r.position || 0); }).catch((e) => { setLastError(e.message); setPhase("idle"); });
      return;
    }
    setCur({ q: text || heard.q, a: heard.a });
    setTurn(turn + 1);
    setPhase("thinking");
  };
  const finishListening = () => {
    stopRec();
    fb(18, [660]);
    const said = `${live.final} ${live.interim}`.trim() || (api ? "" : heard.q);
    // With no recognizer in live mode there is nothing to send yet, so open the box and let them type
    if (settings.review || (api && !said)) { setDraft(said); setPhase("review"); } else send(said);
  };
  finishRef.current = finishListening;
  phaseRef.current = phase;
  sheetRef.current = sheet;
  liveRef.current = live;
  const replay = (item) => { setSheet(null); setCur({ q: item.q, a: item.a }); setPhase("speaking"); fb(14, [523, 659]); say(item.a); };
  const replayCur = () => { if (cur.a) { setPhase("speaking"); fb(14, [523, 659]); say(cur.a); } };
  const copyAnswer = async () => {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(cur.a);
      else {
        const ta = document.createElement("textarea");
        ta.value = cur.a;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {}
  };
  // Switch session from the chips row; a question in flight for the old session is cancelled
  const switchSession = (i) => {
    if (sessionList.indexOf(session) === i) return;
    if (phase === "speaking" || phase === "thinking") {
      hush();
      if (api && idRef.current) api.cancel(idRef.current).catch(() => {});
      reqRef.current = null;
      setPhase("idle");
    }
    set("session", i);
    const s = sessionList[i];
    if (s) setLink(linkOf(s));
    fb(8, null);
  };
  const askSuggestion = (q) => {
    fb(12, [880]);
    if (settings.review) { setDraft(q); setPhase("review"); } else send(q);
  };
  const openType = () => { fb(12, [880]); setDraft(""); setPhase("review"); };

  // Demo: the real app moves thinking → speaking when the /btw response arrives
  useEffect(() => {
    if (phase !== "thinking" || api) return;
    const t = setTimeout(() => {
      setPhase("speaking");
      fb(14, [523, 659]);
      setHistory((h) => [{ id: turn, ...cur, ts: Date.now() }, ...h]);
      say(cur.a);
    }, 1600);
    return () => clearTimeout(t);
  }, [phase]);

  // Demo typing: used when the device can't do live recognition (or mic access is blocked)
  useEffect(() => {
    if (phase !== "listening" || !sim || api) return;
    const words = heard.q.split(" ");
    let i = 0;
    const id = setInterval(() => {
      i++;
      if (i > words.length) { clearInterval(id); setLive({ final: heard.q, interim: "" }); return; }
      setLive({ final: words.slice(0, i - 1).join(" "), interim: words[i - 1] });
    }, 280);
    return () => clearInterval(id);
  }, [phase, sim]);

  // Hands-free: send when the speaker stops (real recognizer calls onEnd; the demo uses a timer)
  useEffect(() => {
    if (phase !== "listening" || settings.input !== "handsfree" || !sim || api) return;
    const t = setTimeout(() => finishRef.current && finishRef.current(), heard.q.split(" ").length * 280 + 1300);
    return () => clearTimeout(t);
  }, [phase, settings.input, sim]);

  useEffect(() => () => { stopRec(); stopSpeech(); }, []);

  // Live mode: backend events (status, answers) arrive here. The handler is replaced every render so it never goes stale.
  handlerRef.current = (ev) => {
    const d = ev.data;
    if (ev.type === "snapshot") {
      setLiveSessions(d.sessions);
      const s = d.sessions[settings.session] || d.sessions[0];
      setLink(d.backend === "offline" ? "offline" : s ? s.link : "idle");
    } else if (ev.type === "status") {
      setLiveSessions((list) => (list ? list.map((s) => (s.id === d.sessionId ? { ...s, link: d.link } : s)) : list));
      if (session && d.sessionId === session.id) setLink(d.link);
    } else if (d.requestId && d.requestId === reqRef.current) {
      if (ev.type === "answer.queued") {
        setQueuePos(d.position || 0);
      } else if (ev.type === "answer.start") {
        setQueuePos(0);
      } else if (ev.type === "answer.delta") {
        textRef.current += d.text;
        setCur((c) => ({ ...c, a: textRef.current }));
        setPhase((p) => (p === "thinking" ? "speaking" : p));
      } else if (ev.type === "answer.done") {
        textRef.current = d.text;
        setCur((c) => ({ ...c, a: d.text }));
        setPhase("speaking");
        fb(14, [523, 659]);
        setQueuePos(0);
        setHistory((h) => [{ id: d.id, q: qRef.current, a: d.text, ts: Date.now() }, ...h]);
        say(d.text);
      } else if (ev.type === "answer.error") {
        setQueuePos(0);
        setLastError(d.message);
        setPhase("idle");
      } else if (ev.type === "answer.cancelled") {
        setQueuePos(0);
        setPhase("idle");
      }
    }
  };
  useEffect(() => {
    if (!api) return;
    api.health().then((h) => { if (h.agent === "claude" || h.agent === "opencode") set("agent", h.agent); }).catch(() => {});
    const sub = api.events((ev) => handlerRef.current(ev), (state) => { if (state === "closed") setLink("offline"); });
    return () => sub.close();
  }, [api]);

  useEffect(() => {
    setDrowsy(false);
    if (phase !== "idle" || (link !== "working" && link !== "idle")) return;
    const t = setTimeout(() => setDrowsy(true), 15000);
    return () => clearTimeout(t);
  }, [phase, link]);

  // Elapsed seconds while an answer is on its way (resets whenever thinking ends)
  useEffect(() => {
    if (phase !== "thinking") { setThinkSecs(0); return; }
    const t0 = Date.now();
    setThinkSecs(0);
    const id = setInterval(() => setThinkSecs(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => clearInterval(id);
  }, [phase]);

  // Escape closes a sheet, or stops speech when no sheet is open
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (sheetRef.current) { setSheet(null); return; }
      if (phaseRef.current === "speaking") { hush(); setPhase("idle"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (link === "done") {
      setCelebrate(true);
      const t = setTimeout(() => setCelebrate(false), 3600);
      return () => clearTimeout(t);
    }
    setCelebrate(false);
    if (link === "offline") { hush(); stopRec(); setPhase("idle"); }
  }, [link]);

  const onMicClick = () => {
    if (phase === "speaking" || phase === "thinking") {
      hush();
      if (api && idRef.current) api.cancel(idRef.current).catch(() => {});
      reqRef.current = null;
      setQueuePos(0);
      setPhase("idle");
    } else if (settings.input !== "hold") {
      if (phase === "idle") startListening();
      else if (phase === "listening") finishListening();
    }
  };
  const onMicDown = () => { if (settings.input === "hold" && phase === "idle") startListening(); };
  const onMicUp = () => { if (settings.input === "hold" && phase === "listening") finishListening(); };

  const [rawLink, linkTone] = LINKS[link];
  const linkText = fill(rawLink);
  const showQuestion = phase === "listening" || phase === "thinking" || phase === "speaking";
  const pandoState = link === "offline" ? "offline" : phase !== "idle" ? STATUS[phase] : MOOD_STATUS[mood];
  // Ambient halo behind Pando: follows what is happening (listening / speaking / done / offline)
  const glowColor = link === "offline" ? C.error : phase === "listening" ? C.secondary : link === "done" && phase === "idle" ? C.success : C.primary;

  return (
    <ClickSpark
      color={C.primary}
      style={{
        position: "relative", width: "100%", maxWidth: 420, minHeight: "100vh", margin: "0 auto", boxSizing: "border-box",
        padding: "20px 20px calc(28px + env(safe-area-inset-bottom, 0px))", background: C.bg, color: C.text, fontFamily: MONO,
        display: "flex", flexDirection: "column", alignItems: "center", transition: "background 300ms, color 300ms", overflow: "hidden",
      }}
    >
      <style>{`
        @keyframes vb-wave { from { transform: scaleY(0.4); } to { transform: scaleY(1); } }
        @keyframes vb-pulse { from { opacity: 0.25; } to { opacity: 1; } }
        @keyframes vb-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
        @keyframes vb-blink { 0%, 93%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.08); } }
        @keyframes vb-talk { from { transform: scaleY(0.5); } to { transform: scaleY(1); } }
        @keyframes vb-ring { from { transform: scale(1); opacity: 0.7; } to { transform: scale(1.7); opacity: 0; } }
        @keyframes vb-breathe { 0%, 100% { transform: scale(1, 1); } 50% { transform: scale(0.994, 1.018); } }
        @keyframes vb-head-idle { 0%, 100% { transform: rotate(-2deg) translateY(0); } 50% { transform: rotate(2deg) translateY(-2px); } }
        @keyframes vb-nod { from { transform: rotate(-1.5deg) translateY(0); } to { transform: rotate(1.5deg) translateY(3px); } }
        @keyframes vb-head-think { 0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-3px) rotate(-2deg); } }
        @keyframes vb-gesture-l { from { transform: rotate(0deg); } to { transform: rotate(10deg); } }
        @keyframes vb-gesture-r { from { transform: rotate(0deg); } to { transform: rotate(-18deg); } }
        @keyframes vb-twitch { 0%, 90%, 100% { transform: rotate(0deg); } 93% { transform: rotate(-10deg); } 96% { transform: rotate(4deg); } }
        @keyframes vb-look { 0%, 20%, 78%, 100% { transform: translate(0, 0); } 26%, 46% { transform: translate(-3px, 1px); } 52%, 72% { transform: translate(3px, -1px); } }
        @keyframes vb-hop { 0%, 100% { transform: translateY(0); } 45% { transform: translateY(-14px) rotate(2deg); } }
        @keyframes vb-snooze { 0%, 100% { transform: rotate(4deg) translateY(6px); } 50% { transform: rotate(7deg) translateY(10px); } }
        @keyframes vb-shiver { from { transform: translateX(-1px); } to { transform: translateX(1px); } }
        @keyframes vb-zzz { 0% { opacity: 0; transform: translate(0, 6px); } 40% { opacity: 1; } 100% { opacity: 0; transform: translate(8px, -14px); } }
        @keyframes vb-sparkle { from { opacity: 0.3; transform: scale(0.4) rotate(0deg); } to { opacity: 1; transform: scale(1.15) rotate(25deg); } }
        @keyframes vb-drip { 0% { opacity: 0; transform: translateY(-4px); } 30% { opacity: 1; } 100% { opacity: 0; transform: translateY(10px); } }
        @keyframes vb-pop { from { opacity: 0; transform: translateY(14px) scale(0.94); } to { opacity: 1; transform: none; } }
        @keyframes vb-swap { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @keyframes vb-icon { from { opacity: 0; transform: scale(0.5) rotate(-40deg); } to { opacity: 1; transform: none; } }
        @keyframes vb-caret { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
        @keyframes vb-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes vb-word { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        @keyframes vb-gradient { from { background-position: 0% 50%; } to { background-position: 300% 50%; } }
        @keyframes vb-sheet { from { transform: translateY(100%); } to { transform: none; } }
        @keyframes vb-kinetic {
          0% { opacity: 0; filter: blur(10px); transform: translateX(-16px) scaleX(1.3); }
          55% { opacity: 1; filter: blur(3px); }
          100% { opacity: 1; filter: blur(0); transform: translateX(0) scaleX(1); }
        }
        @keyframes vb-sway { 0%, 100% { transform: rotateY(-10deg); } 50% { transform: rotateY(10deg); } }
        @keyframes vb-shadow { 0%, 100% { transform: scale(1); opacity: 0.5; } 50% { transform: scale(0.84); opacity: 0.3; } }
        @keyframes vb-glow { 0%, 100% { opacity: 0.5; transform: translateX(-50%) scale(1); } 50% { opacity: 0.85; transform: translateX(-50%) scale(1.07); } }
        @keyframes vb-progress { from { transform: translateX(-130%); } to { transform: translateX(360%); } }
        @keyframes vb-spin { to { transform: rotate(360deg); } }
        button:focus-visible, textarea:focus-visible, input:focus-visible { outline: 2px solid ${C.primary}; outline-offset: 2px; }
        ::selection { background: ${C.primary}55; }
        @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
      `}</style>

      {/* Header: OpenCode link status (tap cycles it, demo only), history, settings */}
      <div style={{ alignSelf: "stretch", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <button
          aria-label={api ? "Connection status" : "Demo: switch connection status"}
          onClick={() => { if (!api) setLink(LINK_ORDER[(LINK_ORDER.indexOf(link) + 1) % LINK_ORDER.length]); }}
          style={{ background: "transparent", border: 0, padding: 0, minHeight: 44, textAlign: "left", color: C.text, fontFamily: MONO, cursor: "pointer" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: C[linkTone] }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: C[linkTone], animation: link === "working" ? "vb-pulse 1100ms ease-in-out infinite alternate" : "none" }} />
            <DecryptedText text={linkText} speed={30} />
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{`${agent.label} · ${session ? session.name : "no session"} · ${api ? "live" : "demo"}`}</div>
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <IconBtn C={C} label="History" onClick={() => setSheet("history")}><HistoryIcon /></IconBtn>
          <IconBtn C={C} label="Settings" onClick={() => setSheet("settings")}><SettingsIcon /></IconBtn>
        </div>
      </div>

      {/* Session switcher: tap a chip to ask that session instead (was buried in Settings) */}
      {sessionList.length > 1 && (
        <div
          role="radiogroup"
          aria-label="Session"
          style={{ alignSelf: "stretch", display: "flex", gap: 8, overflowX: "auto", padding: "14px 2px 4px", scrollbarWidth: "none" }}
        >
          {sessionList.map((s, i) => {
            const isActive = sessionList.indexOf(session) === i;
            return (
              <button
                key={s.id || s.name}
                role="radio"
                aria-checked={isActive}
                aria-label={`Session ${s.name}, ${linkOf(s)}`}
                onClick={() => switchSession(i)}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 7, flex: "0 0 auto", minHeight: 36, padding: "0 13px", borderRadius: 999,
                  border: `1px solid ${isActive ? C.primary : C.border}`, background: isActive ? C.element : "transparent",
                  color: isActive ? C.text : C.muted, font: `500 13px ${MONO}`, cursor: "pointer", maxWidth: 190,
                  transition: "border-color 150ms, color 150ms, background 150ms",
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 4, background: C[toneOf(s)], flex: "0 0 auto" }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Conversation */}
      <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, position: "relative", zIndex: 1 }}>
        <div
          aria-hidden="true"
          style={{
            position: "absolute", top: "16%", left: "50%", width: 360, height: 360, borderRadius: "50%", pointerEvents: "none",
            background: `radial-gradient(circle, ${glowColor}${phase === "idle" ? "1F" : "38"} 0%, transparent 68%)`,
            animation: "vb-glow 3400ms ease-in-out infinite", transition: "background 500ms",
          }}
        />
        <div style={{ alignSelf: "flex-end", minHeight: 52, maxWidth: "85%", display: "flex" }}>
          {showQuestion && (
            <div style={{ padding: "12px 16px", animation: "vb-pop 420ms cubic-bezier(0.2, 1.4, 0.4, 1) both", borderRadius: 16, background: C.element, borderLeft: `3px solid ${C.secondary}`, boxShadow: `0 8px 18px ${C.shadow}, inset 0 1px 0 rgba(255,255,255,0.07)`, color: C.text, fontSize: 15, lineHeight: 1.4 }}>
              {phase === "listening" ? (
                <LiveText C={C} live={live} />
              ) : (
                <KineticText key={cur.q} C={C} text={cur.q} stepMs={45} />
              )}
            </div>
          )}
        </div>

        <div style={{ perspective: 700 }}>
          <Mascot phase={phase} mood={mood} rim={C.primary} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.muted, marginTop: -4 }}>
          <GradientText colors={[C.primary, C.secondary, C.primary]} style={{ fontWeight: 700 }}>pando</GradientText>
          <DecryptedText text={pandoState} speed={35} />
        </div>

        <SpotlightCard
          aria-live="polite"
          color={`${C.primary}26`}
          style={{
            alignSelf: "stretch", minHeight: 128, boxSizing: "border-box", padding: "18px 20px", borderRadius: 16, background: C.panel,
            borderLeft: `3px solid ${C.primary}`, boxShadow: `0 8px 18px ${C.shadow}, inset 0 1px 0 rgba(255,255,255,0.06)`,
            display: "flex", alignItems: phase === "review" ? "stretch" : "center", justifyContent: "flex-start", fontSize: 15, lineHeight: 1.55,
          }}
        >
          {phase === "speaking" && (
            <span aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, height: 3, width: "30%", borderRadius: 2, background: C.primary, animation: "vb-progress 1800ms ease-in-out infinite" }} />
          )}
          {phase === "review" && (
            <div style={{ display: "flex", flexDirection: "column", width: "100%", gap: 6 }}>
              {lastError && <div style={{ fontSize: 13, lineHeight: 1.45, color: C.error }}>{lastError}</div>}
              <div style={{ fontSize: 12, color: C.muted }}>edit if needed, then send</div>
              <textarea
                autoFocus
                aria-label="Edit your question"
                value={draft}
                rows={3}
                placeholder="Ask about this project…"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { fb(18, [660]); send(draft); } }}
                style={{ width: "100%", boxSizing: "border-box", padding: 0, background: "transparent", color: C.text, border: 0, resize: "none", font: `15px/1.55 ${MONO}` }}
              />
            </div>
          )}
          {phase === "speaking" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
              <div style={{ maxHeight: "34vh", overflowY: "auto" }}>
                <KineticText key={cur.id || cur.a} C={C} text={cur.a} stepMs={api ? 40 : 90} cap={api ? 500 : Infinity} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <GhostBtn C={C} label="Replay answer" onClick={replayCur}><ReplayIcon size={16} /> Replay</GhostBtn>
                <GhostBtn C={C} label="Copy answer" onClick={copyAnswer}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />} {copied ? "Copied" : "Copy"}</GhostBtn>
              </div>
            </div>
          )}
          {phase === "thinking" && (
            <Swap>
              <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
                <ShinyText color={C.muted} shineColor={C.text} speed={1.8} shineWidth={50}>{`Asking ${agent.name}…`}</ShinyText>
                <span style={{ fontSize: 12, color: C.muted }}>{queuePos > 0 ? `queued #${queuePos + 1} · ` : ""}{thinkSecs}s · tap the button to cancel</span>
              </span>
            </Swap>
          )}
          {phase === "listening" && <Swap><ShinyText color={C.muted} shineColor={C.text} speed={2.4} shineWidth={50}>I’m listening…</ShinyText></Swap>}
          {phase === "idle" && (
            <div key={`${link}-${lastError}`} style={{ display: "flex", flexDirection: "column", gap: 12, width: "100%", animation: "vb-swap 320ms ease-out both" }}>
              <span style={{ color: lastError ? C.error : C.muted }}>{lastError || fill(IDLE_HINT[link])}</span>
              {lastError && cur.q && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <GhostBtn C={C} label="Try again" onClick={() => { setLastError(""); send(cur.q); }}><ReplayIcon size={16} /> Try again</GhostBtn>
                  <GhostBtn C={C} label="Dismiss error" onClick={() => setLastError("")}>Dismiss</GhostBtn>
                </div>
              )}
              {!lastError && link !== "offline" && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {SUGGESTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => askSuggestion(q)}
                      style={{
                        display: "inline-flex", alignItems: "center", minHeight: 38, padding: "0 14px", borderRadius: 999,
                        border: `1px solid ${C.border}`, background: "transparent", color: C.text, font: `500 13px ${MONO}`, cursor: "pointer",
                        transition: "border-color 150ms, transform 80ms",
                      }}
                    >
                      {q}
                    </button>
                  ))}
                  <button
                    onClick={openType}
                    aria-label="Type a question instead"
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 7, minHeight: 38, padding: "0 14px", borderRadius: 999,
                      border: `1px dashed ${C.border}`, background: "transparent", color: C.muted, font: `500 13px ${MONO}`, cursor: "pointer",
                    }}
                  >
                    <KeyboardIcon size={16} /> Type instead
                  </button>
                </div>
              )}
              {!lastError && cur.a && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <GhostBtn C={C} label="Replay last answer" onClick={replayCur}><ReplayIcon size={16} /> Replay answer</GhostBtn>
                  <GhostBtn C={C} label="Copy last answer" onClick={copyAnswer}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />} {copied ? "Copied" : "Copy"}</GhostBtn>
                </div>
              )}
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* Voice control */}
      <div style={{ height: 40, marginTop: 12 }}>{(phase === "speaking" || phase === "listening") && link !== "offline" && <Wave color={C.primary} />}</div>
      {link === "offline" ? (
        <div style={{ marginTop: 8, height: 88, display: "flex", alignItems: "center" }}>
          <Key C={C} w={220} label={`Reconnect to ${agent.name}`} onClick={() => setLink("working")}>Reconnect</Key>
        </div>
      ) : phase === "review" ? (
        <div style={{ marginTop: 8, height: 88, display: "flex", alignItems: "center", gap: 16 }}>
          <Key C={C} kind="neutral" w={130} label="Cancel" onClick={() => setPhase("idle")}>Cancel</Key>
          <Key C={C} w={130} label="Send question" onClick={() => { fb(18, [660]); send(draft); }}>Send</Key>
        </div>
      ) : (
        <div style={{ position: "relative", width: 88, height: 88, marginTop: 8 }}>
          {phase === "listening" &&
            [0, 1].map((i) => (
              <span key={i} style={{ position: "absolute", inset: 0, borderRadius: 44, border: `2px solid ${C.secondary}`, animation: `vb-ring 1600ms ease-out ${i * 800}ms infinite` }} />
            ))}
          <Key C={C} round w={88} h={88} kind={phase === "listening" ? "secondary" : "primary"} label={labelFor(phase, settings.input)} onClick={onMicClick} onDown={onMicDown} onUp={onMicUp}>
            <span key={phase} style={{ display: "flex", animation: "vb-icon 320ms cubic-bezier(0.2, 1.5, 0.4, 1) both" }}>
              {phase === "thinking" ? (
                <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: "50%", border: "4px solid rgba(0,0,0,0.25)", borderTopColor: C.onKey, animation: "vb-spin 700ms linear infinite" }} />
              ) : phase === "speaking" ? (
                <StopIcon size={34} />
              ) : (
                <MicIcon size={38} />
              )}
            </span>
          </Key>
        </div>
      )}
      <div role="status" style={{ marginTop: 18, fontSize: 14, color: C.muted, textAlign: "center" }}>
        <span key={`${phase}-${link}-${settings.input}`} style={{ display: "inline-block", animation: "vb-swap 300ms ease-out both" }}>
          {link === "offline" ? fill("{A} isn’t reachable") : phase === "review" ? "Check the text first" : labelFor(phase, settings.input)}
        </span>
      </div>

      {/* Sheets */}
      {sheet === "history" && (
        <Sheet C={C} title="History" onClose={() => { setSheet(null); setHistQuery(""); }}>
          {history.length > 0 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <input
                aria-label="Search history"
                value={histQuery}
                onChange={(e) => setHistQuery(e.target.value)}
                placeholder="Search questions and answers…"
                style={{ flex: 1, minWidth: 0, height: 40, padding: "0 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.bg, color: C.text, font: `14px ${MONO}`, outline: "none" }}
              />
              <GhostBtn C={C} label="Clear history" onClick={() => { setHistory([]); setHistQuery(""); }}>Clear all</GhostBtn>
            </div>
          )}
          {history.length === 0 && <div style={{ fontSize: 14, color: C.muted, padding: "12px 0" }}>No questions yet.</div>}
          {history.length > 0 && history.filter((it) => !histQuery || `${it.q} ${it.a}`.toLowerCase().includes(histQuery.toLowerCase())).length === 0 && (
            <div style={{ fontSize: 14, color: C.muted, padding: "12px 0" }}>Nothing matches “{histQuery}”.</div>
          )}
          {history
            .filter((it) => !histQuery || `${it.q} ${it.a}`.toLowerCase().includes(histQuery.toLowerCase()))
            .map((item) => (
              <div key={item.id} style={{ padding: "12px 0", borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <div style={{ flex: 1, borderLeft: `3px solid ${C.secondary}`, paddingLeft: 10, fontSize: 14, lineHeight: 1.4 }}>{item.q}</div>
                  {item.ts && (
                    <span style={{ fontSize: 11, color: C.muted, flex: "0 0 auto" }}>
                      {new Date(item.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 8 }}>
                  <div style={{ flex: 1, fontSize: 14, lineHeight: 1.55 }}><Inline C={C} text={item.a} /></div>
                  <IconBtn C={C} label="Replay answer" onClick={() => replay(item)}><ReplayIcon /></IconBtn>
                </div>
              </div>
            ))}
        </Sheet>
      )}
      {sheet === "settings" && (
        <Sheet C={C} title="Settings" onClose={() => setSheet(null)}>
          <Sec C={C} title="Coding agent">
            {api ? (
              <div style={{ fontSize: 13, lineHeight: 1.5, color: C.muted }}>Connected to {agent.name} through the Voice BTW backend on your computer.</div>
            ) : (
              <Seg C={C} value={settings.agent} onChange={(v) => setSettings((x) => ({ ...x, agent: v, session: 0 }))} options={[["opencode", "OpenCode"], ["claude", "Claude Code"]]} />
            )}
            {settings.agent === "claude" && (
              <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: C.muted }}>
                Claude Code’s /btw answers from the current conversation only: no tools, no follow-ups, nothing saved to its history.
              </div>
            )}
          </Sec>
          <Sec C={C} title="Session">
            {sessionList.length === 0 && <div style={{ fontSize: 13, color: C.muted }}>No sessions found. Open one in {agent.name} first.</div>}
            {sessionList.map((s, i) => {
              const active = sessionList.indexOf(session) === i;
              return (
                <button key={s.id || s.name} role="radio" aria-checked={active} onClick={() => switchSession(i)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", minHeight: 48, padding: 0, background: "transparent", border: 0, color: C.text, font: `500 15px ${MONO}`, cursor: "pointer" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span style={{ color: active ? C.primary : C.muted }}>{active ? "●" : "○"}</span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: C.muted, flex: "0 0 auto" }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: C[toneOf(s)] }} />
                    {linkOf(s)}
                  </span>
                </button>
              );
            })}
          </Sec>
          <Sec C={C} title="Speaking speed">
            <Seg C={C} value={settings.speed} onChange={(v) => set("speed", v)} options={[[0.8, "0.8x"], [1, "1x"], [1.25, "1.25x"], [1.5, "1.5x"]]} />
          </Sec>
          <Sec C={C} title="Voice">
            <Seg C={C} value={settings.voice} onChange={(v) => set("voice", v)} options={[["warm", "Warm"], ["bright", "Bright"]]} />
            <div style={{ marginTop: 10 }}>
              <GhostBtn
                C={C}
                label="Preview voice"
                onClick={() => { hush(); speak("Hi, I’m Pando. I’ll read the agent’s answers aloud like this.", settings, () => {}); }}
              >
                <PlayIcon size={14} /> Preview voice
              </GhostBtn>
            </div>
          </Sec>
          <Sec C={C} title="Asking">
            <Seg C={C} value={settings.input} onChange={(v) => set("input", v)} options={[["tap", "Tap"], ["hold", "Hold"], ["handsfree", "Hands-free"]]} />
          </Sec>
          <Sec C={C} title="Theme">
            <Seg C={C} value={settings.theme} onChange={(v) => set("theme", v)} options={[["dark", "Dark"], ["light", "Light"]]} />
          </Sec>
          <div style={{ marginTop: 12 }}>
            <Toggle C={C} on={settings.review} onChange={(v) => set("review", v)} label="Review before sending" />
            <Toggle C={C} on={settings.sound} onChange={(v) => set("sound", v)} label="Sounds" />
            <Toggle C={C} on={settings.haptics} onChange={(v) => set("haptics", v)} label="Haptics" />
          </div>
        </Sheet>
      )}
    </ClickSpark>
  );
}
