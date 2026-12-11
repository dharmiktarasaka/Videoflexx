/**
 * Fetches a website URL and extracts its copy, structure, fonts, and theme colors.
 */

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function matchOne(html, regex) {
  const m = html.match(regex);
  return m ? stripTags(m[1]) : "";
}

function matchAll(html, regex, limit = 6) {
  const results = [];
  let m;
  while ((m = regex.exec(html)) !== null && results.length < limit) {
    const text = stripTags(m[1]);
    if (text && text.length > 2 && !results.includes(text)) {
      results.push(text);
    }
  }
  return results;
}

function normalizeHex(hex) {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return "#" + h.toLowerCase();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1, hex2) {
  const l1 = luminance(hex1);
  const l2 = luminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function pickReadableInk(bgHex) {
  const darkInk = "#141418";
  const lightInk = "#fafaf9";
  return contrastRatio(bgHex, darkInk) >= contrastRatio(bgHex, lightInk) ? darkInk : lightInk;
}

function extractCssColors(cssText) {
  const vars = {};
  const varRegex = /--([a-zA-Z0-9_-]+)\s*:\s*([^;}{]+);/g;
  let m;
  while ((m = varRegex.exec(cssText)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2].trim();
    const hexMatch = val.match(/#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    if (hexMatch) {
      const norm = normalizeHex(hexMatch[0]);
      if (norm) vars[name] = norm;
    }
  }

  const allHexes = [];
  const hexRegex = /#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g;
  while ((m = hexRegex.exec(cssText)) !== null) {
    const norm = normalizeHex(m[0]);
    if (norm && !allHexes.includes(norm)) allHexes.push(norm);
  }

  return { vars, allHexes };
}

function pickPalette(html, cssText) {
  const themeMeta = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']+)["']/i);
  const metaHex = themeMeta ? normalizeHex(themeMeta[1]) : null;
  const { vars, allHexes } = extractCssColors(cssText);

  const bgCandidates = [
    vars["hero-bg"],
    vars["bg"],
    vars["background"],
    vars["surface"],
    metaHex,
  ].filter(Boolean);

  const accentCandidates = [
    vars["accent"],
    vars["primary"],
    vars["brand"],
    vars["dark-accent"],
    metaHex,
  ].filter(Boolean);

  const heroBg =
    bgCandidates[0] ||
    allHexes.find((h) => h !== "#ffffff" && h !== "#000000") ||
    "#18181b";

  const accent =
    accentCandidates.find((h) => h !== heroBg) ||
    allHexes.find((h) => h !== heroBg && h !== "#ffffff" && h !== "#000000") ||
    "#f97316";

  const heroInk = pickReadableInk(heroBg);
  const darkBg = "#141417";
  const darkElev = "#1f1f24";
  const darkInk = "#fafaf9";
  const darkSoft = "#b4b4be";

  return {
    heroBg,
    heroInk,
    accent: contrastRatio(darkElev, accent) >= 3 ? accent : "#fb923c",
    darkBg,
    darkElev,
    darkInk,
    darkSoft,
  };
}

export async function analyzeWebsite(rawUrl) {
  let targetUrl = rawUrl.trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = "https://" + targetUrl;
  }
  const parsed = new URL(targetUrl);

  const res = await fetch(targetUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; VideoFlexxBot/1.0)",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch ${targetUrl} (HTTP ${res.status})`);
  }

  const html = await res.text();

  // Fetch up to 3 linked stylesheets for theme color/font extraction
  const cssChunks = [];
  const inlineStyles = matchAll(html, /<style[^>]*>([\s\S]*?)<\/style>/gi, 5);
  cssChunks.push(...inlineStyles);

  const linkRegex = /<link[^>]+rel=["'][^"']*stylesheet[^"']*["'][^>]+href=["']([^"']+)["']/gi;
  const cssUrls = [];
  let lm;
  while ((lm = linkRegex.exec(html)) !== null && cssUrls.length < 3) {
    try {
      const resolved = new URL(lm[1], parsed).href;
      if (!resolved.includes("fonts.googleapis.com")) {
        cssUrls.push(resolved);
      }
    } catch {
      // ignore invalid URL
    }
  }

  await Promise.all(
    cssUrls.map(async (u) => {
      try {
        const cr = await fetch(u, { signal: AbortSignal.timeout(6000) });
        if (cr.ok) cssChunks.push(await cr.text());
      } catch {
        // ignore CSS fetch errors
      }
    })
  );

  const combinedCss = cssChunks.join("\n");
  const palette = pickPalette(html, combinedCss);

  const rawTitle =
    matchOne(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    matchOne(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ||
    parsed.hostname;

  const productName = rawTitle.split(/[|\-—·:]/)[0].trim().slice(0, 36) || parsed.hostname;

  const h1 = matchOne(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const metaDesc =
    matchOne(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    matchOne(html, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);

  const paragraphs = matchAll(html, /<p[^>]*>([\s\S]*?)<\/p>/gi, 8).filter(
    (p) => p.length >= 20 && p.length <= 180
  );
  const headings = matchAll(html, /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi, 8).filter(
    (h) => h.length >= 4 && h.length <= 70
  );

  const headline = (h1 && h1.length <= 70 ? h1 : rawTitle).slice(0, 70);
  const subheadline = (metaDesc || paragraphs[0] || `Built to ship faster on ${parsed.hostname}.`).slice(0, 130);

  const highlights = [];
  for (let i = 0; i < 3; i++) {
    const title = headings[i] || ["Fast Setup", "Built-In Flow", "Ready to Ship"][i];
    const desc =
      paragraphs[i + 1] ||
      paragraphs[0] ||
      metaDesc ||
      `Explore ${productName} at ${parsed.hostname}.`;
    highlights.push({
      num: `0${i + 1}`,
      title: title.slice(0, 34),
      desc: desc.slice(0, 95),
    });
  }

  // Extract Google Fonts link if present
  const gfMatch = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"'\s>]+/i);

  return {
    url: parsed.href,
    hostname: parsed.hostname.replace(/^www\./, ""),
    productName,
    headline,
    subheadline,
    highlights,
    palette,
    googleFontUrl: gfMatch ? gfMatch[0] : null,
  };
}
