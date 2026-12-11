export async function renderProjectInBrowser(projectState) {
  const canvas = document.createElement("canvas");
  canvas.width = projectState.width;
  canvas.height = projectState.height;
  const ctx = canvas.getContext("2d");

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4000000 });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });

  const startTime = performance.now();
  recorder.start();

  function wrapLines(text, maxW, font) {
    ctx.font = font;
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (maxW && ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  await new Promise((resolve) => {
    function frame(now) {
      const elapsed = (now - startTime) / 1000;
      if (elapsed >= 20) {
        recorder.stop();
        return resolve();
      }
      const scene =
        projectState.scenes.find((s) => elapsed >= s.start && elapsed < s.start + s.duration) ||
        projectState.scenes[projectState.scenes.length - 1];
      const localT = elapsed - scene.start;

      ctx.fillStyle = scene.bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const grad = ctx.createRadialGradient(
        canvas.width * 0.8,
        canvas.height * 0.15,
        20,
        canvas.width * 0.8,
        canvas.height * 0.15,
        canvas.width * 0.55
      );
      grad.addColorStop(0, "rgba(255,255,255,0.12)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      scene.elements.forEach((el) => {
        if (!el.box) return;
        ctx.save();
        ctx.fillStyle = el.boxBg || "#1f1f24";
        ctx.strokeStyle = "rgba(255,255,255,0.1)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(el.boxX ?? el.x - 32, el.boxY ?? el.y - 32, el.boxWidth || 520, el.boxHeight || 360, 24);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      scene.elements.forEach((el, idx) => {
        const delay = 0.08 + idx * 0.14;
        const p = Math.max(0, Math.min(1, (localT - delay) / 0.35));
        const ease = 1 - Math.pow(1 - p, 3);
        const yOffset = (1 - ease) * 30;
        ctx.save();
        ctx.globalAlpha = ease;
        const font = `${el.fontWeight || 600} ${Math.round(el.fontSize)}px ${
          el.mono ? '"Geist Mono", monospace' : '"Geist", sans-serif'
        }`;
        ctx.font = font;
        ctx.textBaseline = "top";

        if (el.pill) {
          const tw = ctx.measureText(el.text).width;
          ctx.fillStyle = el.bgColor || "#111";
          ctx.beginPath();
          ctx.roundRect(el.x, el.y + yOffset, tw + 56, el.fontSize * 1.18 + 28, 999);
          ctx.fill();
          ctx.fillStyle = el.color;
          ctx.fillText(el.text, el.x + 28, el.y + yOffset + 14);
        } else {
          ctx.fillStyle = el.color;
          const lines = wrapLines(el.text, el.maxWidth, font);
          lines.forEach((ln, li) => {
            ctx.fillText(ln, el.x, el.y + yOffset + li * el.fontSize * 1.18);
          });
        }
        ctx.restore();
      });

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });

  const blob = await donePromise;
  return URL.createObjectURL(blob);
}
