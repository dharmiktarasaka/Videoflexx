import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { analyzeWebsite } from "./analyzer.mjs";
import { buildComposition, buildCompositionFromState, renderJobVideo, MUSIC_TRACKS } from "./composer.mjs";

const PORT = 4173;
const PUBLIC_DIR = fs.existsSync(path.resolve("dist", "index.html"))
  ? path.resolve("dist")
  : path.resolve("public");
const JOBS_DIR = path.resolve("brag-jobs");
fs.mkdirSync(JOBS_DIR, { recursive: true });

const jobs = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
  ".json": "application/json",
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 64 * 1024) reject(new Error("Payload too large"));
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function serveVideoWithRange(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : total - 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Type": "video/mp4",
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": total,
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

async function runJob(jobId, url, tone, format) {
  const job = jobs.get(jobId);
  const jobDir = path.join(JOBS_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const addLog = (msg) => {
    const clean = msg.replace(/\x1b\[[0-9;]*m/g, "").trim();
    if (!clean) return;
    job.logs.push(clean);
    if (job.logs.length > 30) job.logs.shift();
  };

  try {
    job.status = "analyzing";
    job.step = "Fetching & analyzing website theme and copy...";
    addLog(`Analyzing ${url}`);
    const analysis = await analyzeWebsite(url);
    job.analysis = analysis;

    job.status = "composing";
    job.step = "Building themed Hyperframes composition...";
    addLog(`Extracted theme: ${analysis.palette.heroBg} / ${analysis.palette.accent}`);
    const { shareCopy, state } = buildComposition(jobDir, analysis, { tone, format });
    job.shareCopy = shareCopy;
    job.project = state;

    job.status = "rendering";
    job.step = "Rendering 20s MP4 video with music & SFX (this takes ~2–4 mins)...";
    const { videoFile, posterFile } = await renderJobVideo(jobDir, addLog);

    job.status = "done";
    job.step = "Video ready!";
    job.videoUrl = `/jobs/${jobId}/${videoFile}`;
    job.posterUrl = `/jobs/${jobId}/${posterFile}`;
  } catch (err) {
    job.status = "error";
    job.step = "Failed";
    job.error = err.message || String(err);
    addLog(`Error: ${job.error}`);
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);

  if (req.method === "POST" && urlPath === "/api/generate") {
    try {
      const raw = await readBody(req);
      const { url, tone = "default", format = "landscape" } = JSON.parse(raw || "{}");
      if (!url || typeof url !== "string" || !url.trim()) {
        return sendJson(res, 400, { error: "Please enter a valid website URL." });
      }
      const id = crypto.randomBytes(5).toString("hex");
      const job = {
        id,
        url: url.trim(),
        tone,
        format,
        status: "queued",
        step: "Starting...",
        logs: [],
        analysis: null,
        shareCopy: null,
        videoUrl: null,
        posterUrl: null,
        error: null,
      };
      jobs.set(id, job);
      runJob(id, url.trim(), tone, format);
      return sendJson(res, 202, { id });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "GET" && urlPath === "/api/tracks") {
    return sendJson(res, 200, MUSIC_TRACKS);
  }

  if (req.method === "POST" && urlPath.startsWith("/api/jobs/") && urlPath.endsWith("/save")) {
    const id = urlPath.slice("/api/jobs/".length, -"/save".length).trim();
    const job = jobs.get(id);
    if (!job) return sendJson(res, 404, { error: "Job not found" });
    try {
      const raw = await readBody(req);
      const { project } = JSON.parse(raw || "{}");
      if (!project || !Array.isArray(project.scenes)) {
        return sendJson(res, 400, { error: "Invalid project payload" });
      }
      job.project = project;
      const jobDir = path.join(JOBS_DIR, id);
      buildCompositionFromState(jobDir, project);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "POST" && urlPath.startsWith("/api/jobs/") && urlPath.endsWith("/rerender")) {
    const id = urlPath.slice("/api/jobs/".length, -"/rerender".length).trim();
    const job = jobs.get(id);
    if (!job) return sendJson(res, 404, { error: "Job not found" });
    try {
      const raw = await readBody(req);
      const { project } = JSON.parse(raw || "{}");
      if (!project || !Array.isArray(project.scenes)) {
        return sendJson(res, 400, { error: "Invalid project payload" });
      }
      job.project = project;
      job.status = "rendering";
      job.step = "Re-rendering edited video...";
      job.error = null;
      job.logs.push("Re-building composition with your edits...");
      const jobDir = path.join(JOBS_DIR, id);
      buildCompositionFromState(jobDir, project);
      renderJobVideo(jobDir, (msg) => {
        const clean = msg.replace(/\x1b\[[0-9;]*m/g, "").trim();
        if (clean) {
          job.logs.push(clean);
          if (job.logs.length > 30) job.logs.shift();
        }
      })
        .then(({ videoFile, posterFile }) => {
          job.status = "done";
          job.step = "Updated video ready!";
          job.videoUrl = `/jobs/${id}/${videoFile}`;
          job.posterUrl = `/jobs/${id}/${posterFile}`;
        })
        .catch((err) => {
          job.status = "error";
          job.step = "Failed";
          job.error = err.message || String(err);
        });
      return sendJson(res, 202, { id });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "GET" && urlPath.startsWith("/api/jobs/")) {
    const id = urlPath.replace("/api/jobs/", "").trim();
    let job = jobs.get(id);
    if (!job) {
      const jobDir = path.join(JOBS_DIR, id);
      const projFile = path.join(jobDir, "project.json");
      if (fs.existsSync(projFile)) {
        const project = JSON.parse(fs.readFileSync(projFile, "utf-8"));
        const files = fs.readdirSync(jobDir);
        const mp4s = files.filter((f) => /^brag(\.\d+)?\.mp4$/.test(f)).sort();
        const jpgs = files.filter((f) => /^brag(\.\d+)?\.jpg$/.test(f)).sort();
        const latestMp4 = mp4s[mp4s.length - 1];
        const latestJpg = jpgs[jpgs.length - 1];
        job = {
          id,
          status: latestMp4 ? "done" : "ready",
          step: latestMp4 ? "Loaded saved project" : "Ready",
          logs: [],
          project,
          shareCopy: fs.existsSync(path.join(jobDir, "share-copy.txt"))
            ? fs.readFileSync(path.join(jobDir, "share-copy.txt"), "utf-8")
            : "",
          videoUrl: latestMp4 ? `/jobs/${id}/${latestMp4}` : null,
          posterUrl: latestJpg ? `/jobs/${id}/${latestJpg}` : null,
        };
        jobs.set(id, job);
      }
    }
    if (!job) return sendJson(res, 404, { error: "Job not found" });
    return sendJson(res, 200, job);
  }

  if (req.method === "GET" && urlPath.startsWith("/jobs/")) {
    const rel = urlPath.replace("/jobs/", "");
    const filePath = path.join(JOBS_DIR, rel);
    if (!filePath.startsWith(JOBS_DIR) || !fs.existsSync(filePath)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    if (filePath.endsWith(".mp4")) return serveVideoWithRange(req, res, filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    return fs.createReadStream(filePath).pipe(res);
  }

  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Video Flexx running at http://localhost:${PORT}`);
});
