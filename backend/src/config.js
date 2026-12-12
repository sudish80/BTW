import fs from "node:fs";
import crypto from "node:crypto";

export function loadDotEnv(file = ".env", env = process.env) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

function persistedToken(file) {
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const token = crypto.randomBytes(24).toString("base64url");
  fs.writeFileSync(file, token, { mode: 0o600 });
  return token;
}

export function loadConfig(env = process.env) {
  return {
    host: env.HOST || "0.0.0.0",
    port: Number(env.PORT || 7777),
    token: env.VOICE_BTW_TOKEN || persistedToken(env.TOKEN_FILE || ".voice-btw-token"),
    agent: (env.AGENT || "mock").toLowerCase(),
    corsOrigin: env.CORS_ORIGIN || "*",
    pollMs: Number(env.POLL_MS || 2000),
    voiceHint: env.VOICE_HINT !== "false",
    btwTimeoutMs: Number(env.BTW_TIMEOUT_MS || 180000),
    opencode: {
      baseUrl: env.OPENCODE_URL || "http://127.0.0.1:4096",
      username: env.OPENCODE_SERVER_USERNAME || "opencode",
      password: env.OPENCODE_SERVER_PASSWORD || "",
      apiPrefix: env.OPENCODE_API_PREFIX ?? "/api",
    },
    claude: {
      tmuxBin: env.TMUX_BIN || "tmux",
      targets: env.CLAUDE_TMUX_TARGETS || "",
      quietMs: Number(env.CLAUDE_QUIET_MS || 1500),
    },
    speech: { sttCmd: env.STT_CMD || "", ttsCmd: env.TTS_CMD || "", ttsMime: env.TTS_MIME || "audio/wav" },
  };
}
