// Capture real Voice BTW UI states (demo mode) with the headless Chrome
// OpenFilm downloaded, via the playwright-core bundled in its npx cache.
const { chromium } = require("/home/sudish/.npm/_npx/ab5ca1f87d8cabd8/node_modules/playwright-core");
const fs = require("fs");

const EXE = "/mnt/bulk/tmp/opencode/pw-browsers/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = "/home/sudish/BTW/voice-btw/promo/assets";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] });
  const ctx = await browser.newContext({
    viewport: { width: 420, height: 880 },
    deviceScaleFactor: 2,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const shot = async (name) => {
    await page.screenshot({ path: `${OUT}/${name}.png` });
    console.log("shot", name);
  };
  const click = async (label) => {
    const el = page.locator(`button[aria-label="${label}"]`).first();
    if (await el.count()) { await el.click({ timeout: 3000 }); console.log("clicked", label); }
    else console.log("missing", label);
  };

  await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
  await wait(6500);                       // demo auto-speaking, scramble settled + kinetic text revealed
  await shot("ui-speaking");

  await click("Tap to stop"); await wait(800);
  await shot("ui-idle");                  // suggestions + type instead + session chips

  await click("Tap to ask"); await wait(1500);
  await shot("ui-listening");             // simulated live transcript in demo

  await click("Tap to send"); await wait(600);
  await shot("ui-review");                // editable question

  await click("Send question"); await wait(750);
  await shot("ui-thinking");              // asking… (demo thinks 1.6s)

  await wait(2200);                       // -> speaking again
  await click("Tap to stop"); await wait(600);
  await click("Settings"); await wait(900);
  await shot("ui-settings");

  await page.locator("button[aria-label='Close']").first().click().catch(() => {});
  await wait(500);
  await click("History"); await wait(900);
  await shot("ui-history");

  await browser.close();
  console.log("done", fs.readdirSync(OUT).filter(f => f.startsWith("ui-")).join(", "));
})().catch((e) => { console.error(e); process.exit(1); });
