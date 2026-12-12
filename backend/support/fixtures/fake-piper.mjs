import fs from "node:fs";
let text = "";
process.stdin.on("data", (d) => (text += d));
process.stdin.on("end", () => fs.writeFileSync(process.argv[2], `RIFF|scale=${process.argv[3]}|${text}`));
