import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const DIMENSIONS = {
  landscape: { width: 1920, height: 1080 },
  vertical: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
};

export const MUSIC_TRACKS = [
  { id: "happy-beats-business-moves-vol-1-by-ende-dot-app.mp3", label: "Happy Beats Vol. 1 (Upbeat)" },
  { id: "happy-beats-business-moves-vol-9-by-ende-dot-app.mp3", label: "Happy Beats Vol. 9 (Polished)" },
  { id: "happy-beats-business-moves-vol-10-by-ende-dot-app.mp3", label: "Happy Beats Vol. 10 (Punchy)" },
  { id: "happy-beats-business-moves-vol-11-by-ende-dot-app.mp3", label: "Happy Beats Vol. 11 (Energetic)" },
  { id: "happy-beats-business-moves-vol-12-by-ende-dot-app.mp3", label: "Happy Beats Vol. 12 (Minimal)" },
];

const TONE_MUSIC = {
  default: MUSIC_TRACKS[0].id,
  polished: MUSIC_TRACKS[1].id,
  "yc-parody": MUSIC_TRACKS[2].id,
  chaotic: MUSIC_TRACKS[3].id,
  deadpan: MUSIC_TRACKS[4].id,
  cinematic: MUSIC_TRACKS[1].id,
  "app-store": MUSIC_TRACKS[0].id,
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildShareCopy(analysis, tone) {
  if (tone === "yc-parody") {
    return `We built ${analysis.productName} to solve ${analysis.subheadline}\nCheck it out at ${analysis.url}`;
  }
  if (tone === "chaotic") {
    return `${analysis.headline.toUpperCase()}.\n${analysis.productName} is live at ${analysis.url}`;
  }
  if (tone === "deadpan") {
    return `I made ${analysis.productName}.\n${analysis.subheadline}\n${analysis.url}`;
  }
  return `Meet ${analysis.productName} — ${analysis.subheadline}\n${analysis.url}`;
}

export function createProjectState(analysis, options = {}) {
  const format = DIMENSIONS[options.format] ? options.format : "landscape";
  const { width, height } = DIMENSIONS[format];
  const tone = options.tone || "default";
  const isVertical = format === "vertical";
  const { palette } = analysis;
  const musicFile = TONE_MUSIC[tone] || TONE_MUSIC.default;

  const padX = isVertical ? 72 : 120;
  const hookSize = isVertical ? 96 : format === "square" ? 104 : 120;

  return {
    format,
    width,
    height,
    tone,
    musicFile,
    palette: { ...palette },
    scenes: [
      {
        id: "scene-1",
        name: "Scene 1 · Hook",
        start: 0,
        duration: 3.5,
        bgColor: palette.heroBg,
        elements: [
          { id: "s1-brand", label: "Brand Name", text: analysis.productName, x: padX, y: 56, fontSize: 30, color: palette.heroInk, fontWeight: 700, mono: true },
          { id: "s1-pill", label: "Domain Pill", text: analysis.hostname, x: width - padX - 320, y: 48, fontSize: 24, color: palette.heroBg, bgColor: palette.heroInk, pill: true, mono: true },
          { id: "s1-headline", label: "Hook Headline", text: analysis.headline, x: padX, y: isVertical ? 480 : 300, fontSize: hookSize, color: palette.heroInk, fontWeight: 900, maxWidth: width - padX * 2 },
          { id: "s1-sub", label: "Subheadline", text: analysis.subheadline, x: padX, y: isVertical ? 880 : 620, fontSize: isVertical ? 36 : 40, color: palette.heroInk, fontWeight: 500, maxWidth: width - padX * 2 },
        ],
      },
      {
        id: "scene-2",
        name: "Scene 2 · Website Card",
        start: 3.5,
        duration: 4.5,
        bgColor: palette.darkBg,
        elements: [
          { id: "s2-url", label: "Website URL", text: analysis.url, x: padX + 44, y: isVertical ? 660 : 350, fontSize: isVertical ? 34 : 44, color: palette.accent, fontWeight: 700, mono: true, maxWidth: width - padX * 2 - 88, box: true, boxBg: palette.darkElev, boxWidth: width - padX * 2, boxHeight: isVertical ? 440 : 360, boxX: padX, boxY: isVertical ? 580 : 280 },
          { id: "s2-claim", label: "Value Claim", text: analysis.subheadline, x: padX + 44, y: isVertical ? 780 : 455, fontSize: isVertical ? 34 : 40, color: palette.darkInk, fontWeight: 600, maxWidth: width - padX * 2 - 88 },
        ],
      },
      {
        id: "scene-3",
        name: "Scene 3 · Highlights",
        start: 8.0,
        duration: 8.0,
        bgColor: palette.darkBg,
        elements: [
          { id: "s3-eyebrow", label: "Eyebrow", text: `${analysis.hostname} · highlights`, x: padX, y: isVertical ? 170 : 115, fontSize: 26, color: palette.accent, fontWeight: 600, mono: true },
          { id: "s3-heading", label: "Section Heading", text: `What ${analysis.productName} brings.`, x: padX, y: isVertical ? 230 : 170, fontSize: isVertical ? 54 : 68, color: palette.darkInk, fontWeight: 800, maxWidth: width - padX * 2 },
          ...analysis.highlights.flatMap((h, i) => {
            const cardX = isVertical ? padX : padX + i * 570;
            const cardY = isVertical ? 410 + i * 440 : 330;
            const cardW = isVertical ? width - padX * 2 : 536;
            const cardH = isVertical ? 380 : 460;
            return [
              { id: `s3-c${i + 1}-title`, label: `Card ${i + 1} Title`, text: `${h.num} · ${h.title}`, x: cardX + 32, y: cardY + 38, fontSize: 34, color: palette.darkInk, fontWeight: 800, maxWidth: cardW - 64, box: true, boxBg: palette.darkElev, boxWidth: cardW, boxHeight: cardH, boxX: cardX, boxY: cardY },
              { id: `s3-c${i + 1}-desc`, label: `Card ${i + 1} Desc`, text: h.desc, x: cardX + 32, y: cardY + 135, fontSize: 28, color: palette.darkSoft, fontWeight: 400, maxWidth: cardW - 64 },
            ];
          }),
        ],
      },
      {
        id: "scene-4",
        name: "Scene 4 · Outro",
        start: 16.0,
        duration: 4.0,
        bgColor: palette.heroBg,
        elements: [
          { id: "s4-mark", label: "Outro Brand", text: analysis.productName, x: padX, y: isVertical ? 540 : 270, fontSize: isVertical ? 84 : 116, color: palette.heroInk, fontWeight: 900, maxWidth: width - padX * 2 },
          { id: "s4-line", label: "Outro Tagline", text: analysis.headline, x: padX, y: isVertical ? 740 : 460, fontSize: isVertical ? 36 : 44, color: palette.heroInk, fontWeight: 600, maxWidth: width - padX * 2 },
          { id: "s4-cta", label: "CTA Domain", text: analysis.hostname, x: padX, y: isVertical ? 920 : 620, fontSize: 32, color: palette.heroBg, bgColor: palette.heroInk, pill: true, mono: true },
        ],
      },
    ],
  };
}

export function buildComposition(jobDir, analysis, options = {}) {
  const state = createProjectState(analysis, options);
  const shareCopy = buildShareCopy(analysis, state.tone);
  fs.writeFileSync(path.join(jobDir, "share-copy.txt"), shareCopy, "utf-8");
  const { compDir } = buildCompositionFromState(jobDir, state);
  return { compDir, shareCopy, state };
}

export function buildCompositionFromState(jobDir, state) {
  const { width, height, format, musicFile, scenes } = state;
  const compDir = path.join(jobDir, "composition");
  fs.mkdirSync(path.join(compDir, "assets", "music"), { recursive: true });
  fs.mkdirSync(path.join(compDir, "assets", "sfx", "impact"), { recursive: true });
  fs.mkdirSync(path.join(compDir, "assets", "sfx", "interface"), { recursive: true });
  fs.mkdirSync(path.join(compDir, "assets", "sfx", "casino"), { recursive: true });

  fs.writeFileSync(path.join(jobDir, "project.json"), JSON.stringify(state, null, 2), "utf-8");

  const skillAssets = path.resolve("skills", "brag", "assets");
  const safeMusic = MUSIC_TRACKS.some((t) => t.id === musicFile) ? musicFile : MUSIC_TRACKS[0].id;

  fs.copyFileSync(path.join(skillAssets, "music", safeMusic), path.join(compDir, "assets", "music", safeMusic));
  fs.copyFileSync(path.join(skillAssets, "sfx", "impact", "impactSoft_medium_001.ogg"), path.join(compDir, "assets", "sfx", "impact", "impactSoft_medium_001.ogg"));
  fs.copyFileSync(path.join(skillAssets, "sfx", "impact", "impactBell_heavy_000.ogg"), path.join(compDir, "assets", "sfx", "impact", "impactBell_heavy_000.ogg"));
  fs.copyFileSync(path.join(skillAssets, "sfx", "interface", "click_003.ogg"), path.join(compDir, "assets", "sfx", "interface", "click_003.ogg"));
  fs.copyFileSync(path.join(skillAssets, "sfx", "casino", "card-slide-1.ogg"), path.join(compDir, "assets", "sfx", "casino", "card-slide-1.ogg"));

  fs.writeFileSync(
    path.join(compDir, "hyperframes.json"),
    JSON.stringify({
      $schema: "https://hyperframes.heygen.com/schema/hyperframes.json",
      paths: { blocks: "compositions", components: "compositions/components", assets: "assets" },
      media: { autoProxy: true },
    }, null, 2)
  );
  fs.writeFileSync(
    path.join(compDir, "package.json"),
    JSON.stringify({ name: "brag-composition", version: "1.0.0", private: true, scripts: { check: "hyperframes check", render: "hyperframes render --output ../brag.mp4" } }, null, 2)
  );

  const scenesHtml = scenes
    .map((scene) => {
      const boxesHtml = scene.elements
        .filter((el) => el.box)
        .map(
          (el) =>
            `<div class="card-box" style="position:absolute;left:${Math.round(el.boxX ?? el.x - 32)}px;top:${Math.round(el.boxY ?? el.y - 32)}px;width:${Math.round(el.boxWidth || 520)}px;height:${Math.round(el.boxHeight || 360)}px;background:${el.boxBg || "#1f1f24"};border:2px solid rgba(255,255,255,0.09);border-radius:24px;box-shadow:0 24px 64px rgba(0,0,0,0.35);"></div>`
        )
        .join("\n        ");

      const elsHtml = scene.elements
        .map((el) => {
          const styles = [
            `position:absolute`,
            `left:${Math.round(el.x)}px`,
            `top:${Math.round(el.y)}px`,
            `font-size:${Math.round(el.fontSize)}px`,
            `color:${el.color}`,
            `font-weight:${el.fontWeight || 600}`,
            `line-height:1.18`,
            el.mono ? `font-family:var(--font-mono)` : `font-family:var(--font-display)`,
            el.maxWidth ? `max-width:${el.maxWidth}px` : ``,
            el.pill ? `background:${el.bgColor || "#111"};padding:14px 28px;border-radius:999px;display:inline-block` : ``,
          ]
            .filter(Boolean)
            .join(";");
          return `<div id="${escapeHtml(el.id)}" class="el" style="${styles}">${escapeHtml(el.text)}</div>`;
        })
        .join("\n        ");

      return `<section id="${escapeHtml(scene.id)}" class="scene clip" data-start="${scene.start}" data-duration="${scene.duration}" data-track-index="0" style="background:${scene.bgColor};">
        <div class="scene-glow"></div>
        ${boxesHtml}
        ${elsHtml}
      </section>`;
    })
    .join("\n      ");

  const animLines = scenes
    .map((scene, sIdx) => {
      const lines = [`tl.set("#${scene.id}", { autoAlpha: 1 }, ${scene.start});`];
      scene.elements.forEach((el, eIdx) => {
        const t = +(scene.start + 0.08 + eIdx * 0.14).toFixed(2);
        lines.push(`tl.fromTo("#${el.id}", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: "power3.out" }, ${t});`);
      });
      if (sIdx < scenes.length - 1) {
        lines.push(`tl.set("#${scene.id}", { autoAlpha: 0 }, ${scene.start + scene.duration});`);
      }
      return lines.join("\n      ");
    })
    .join("\n\n      ");

  const html = `<!doctype html>
<html lang="en" data-resolution="${format}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <title>Brag Composition</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700;900&family=Geist+Mono:wght@400;500;700&display=swap" rel="stylesheet" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      :root {
        --font-display: "Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        --font-mono: "Geist Mono", ui-monospace, "Cascadia Mono", "Consolas", monospace;
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
      .scene { position: absolute; inset: 0; width: ${width}px; height: ${height}px; opacity: 0; visibility: hidden; }
      .scene-glow {
        position: absolute;
        inset: 0;
        background: radial-gradient(circle at 80% 15%, rgba(255,255,255,0.12), transparent 55%);
        pointer-events: none;
      }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="20" data-width="${width}" data-height="${height}">
      <audio id="bgm" data-start="0" data-duration="20" data-track-index="1" data-volume="0.32" data-fade-out="1.5" src="assets/music/${safeMusic}"></audio>
      <audio id="sfx-hook" data-start="0.3" data-track-index="2" data-volume="0.7" src="assets/sfx/impact/impactSoft_medium_001.ogg"></audio>
      <audio id="sfx-cmd" data-start="3.8" data-track-index="2" data-volume="0.65" src="assets/sfx/interface/click_003.ogg"></audio>
      <audio id="sfx-c1" data-start="8.4" data-track-index="2" data-volume="0.6" src="assets/sfx/casino/card-slide-1.ogg"></audio>
      <audio id="sfx-outro" data-start="16.02" data-track-index="2" data-volume="0.75" src="assets/sfx/impact/impactBell_heavy_000.ogg"></audio>

      ${scenesHtml}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      ${animLines}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>`;

  fs.writeFileSync(path.join(compDir, "index.html"), html, "utf-8");
  return { compDir };
}

function runProcess(cmd, args, cwd, onLog) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = path.join(process.env.USERPROFILE || "", "ffmpeg", "ffmpeg-9.1-essentials_build", "bin");
    const env = { ...process.env, PATH: `${ffmpegBin};${process.env.PATH || ""}` };
    const child = spawn(cmd, args, { cwd, env, shell: true });
    let stderr = "";
    child.stdout.on("data", (d) => { const line = d.toString().trim(); if (line && onLog) onLog(line); });
    child.stderr.on("data", (d) => { const text = d.toString(); stderr += text; const line = text.trim(); if (line && onLog) onLog(line); });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}

function findHyperframesBin() {
  const npxCache = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  if (fs.existsSync(npxCache)) {
    for (const dir of fs.readdirSync(npxCache)) {
      const candidate = path.join(npxCache, dir, "node_modules", "hyperframes", "bin", "hyperframes.mjs");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

export async function renderJobVideo(jobDir, onLog) {
  const compDir = path.join(jobDir, "composition");
  const stamp = Date.now();
  const rawName = `brag.raw.${stamp}.mp4`;
  const posterName = `brag.${stamp}.jpg`;
  const finalName = `brag.${stamp}.mp4`;

  const hfBin = findHyperframesBin();
  if (hfBin) {
    await runProcess("node", [`"${hfBin}"`, "render", "--workers", "2", "--output", `../${rawName}`], compDir, onLog);
  } else {
    await runProcess("npx", ["--yes", "hyperframes@0.10.25", "render", "--workers", "2", "--output", `../${rawName}`], compDir, onLog);
  }
  await runProcess("ffmpeg", ["-y", "-ss", "2.0", "-i", rawName, "-frames:v", "1", "-q:v", "2", posterName], jobDir, onLog);
  await runProcess(
    "ffmpeg",
    [
      "-y", "-i", rawName, "-i", posterName,
      "-filter_complex", '"[0:v][1:v]overlay=0:0:enable=\'eq(n,0)\'[v]"',
      "-map", '"[v]"', "-map", '"0:a?"',
      "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p",
      "-c:a", "copy", "-movflags", "+faststart", finalName,
    ],
    jobDir,
    onLog
  );
  try { fs.unlinkSync(path.join(jobDir, rawName)); } catch {}
  return { videoFile: finalName, posterFile: posterName };
}
