import os from "node:os";
import QRCode from "qrcode";
import { loadDotEnv, loadConfig } from "./config.js";
import { createAdapter } from "./adapters/index.js";
import { createApp } from "./app.js";

loadDotEnv();
const config = loadConfig();
const app = createApp({ config, adapter: createAdapter(config) });
const addr = await app.start();

const lan = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i.address);
const hosts = lan.length ? lan : ["localhost"];

console.log(`\nVoice BTW backend ${config.agent === "mock" ? "(demo mode, no agent) " : ""}listening on port ${addr.port}`);
console.log(`Agent: ${config.agent}`);
console.log(`Token: ${config.token}\n`);
for (const h of hosts) console.log(`  Phone / app URL:  http://${h}:${addr.port}`);
console.log(`\nWeb prototype link:  http://localhost:5173/?backend=http://${hosts[0]}:${addr.port}&token=${config.token}\n`);

// Scan-to-connect QR for the Android app: encodes the same backend+token as a
// voicebtw:// deep link, so scanning it (in-app camera, or the phone camera which
// opens the link) connects the app to this backend — and through it to OpenCode.
const deepLink = `voicebtw://connect?backend=http://${hosts[0]}:${addr.port}&token=${config.token}`;
try {
  console.log("Scan with the Voice BTW app (Settings → Scan QR code):");
  console.log(await QRCode.toString(deepLink, { type: "terminal", small: true }));
  await QRCode.toFile("voice-btw-qr.png", deepLink, { width: 512, margin: 2 });
  console.log("QR code also saved to voice-btw-qr.png\n");
} catch (e) {
  console.log(`(QR code unavailable: ${e.message})\n`);
}

const quit = async () => {
  await app.stop();
  process.exit(0);
};
process.on("SIGINT", quit);
process.on("SIGTERM", quit);
