import fs from "node:fs";
import path from "node:path";

const srcDir = path.resolve("public");
const outDir = path.resolve("dist");
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(srcDir, outDir, { recursive: true });
console.log("Built Vercel static output in dist/");
