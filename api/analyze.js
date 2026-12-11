import { analyzeWebsite } from "../app/analyzer.mjs";
import { createProjectState } from "../app/composer.mjs";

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

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { url, tone = "default", format = "landscape" } = body;
    if (!url || typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ error: "Please enter a valid website URL." });
    }
    const analysis = await analyzeWebsite(url.trim());
    const project = createProjectState(analysis, { tone, format });
    const shareCopy = buildShareCopy(analysis, tone);
    return res.status(200).json({ analysis, project, shareCopy });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Failed to analyze website" });
  }
}
