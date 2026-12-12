import fs from "node:fs";
const f = process.argv[2];
if (!fs.existsSync(f) || fs.statSync(f).size === 0) process.exit(2);
console.log("[00:00:00.000 --> 00:00:02.000]   why did you pick");
console.log("[00:00:02.000 --> 00:00:03.000]   postgres");
