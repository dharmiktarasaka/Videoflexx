import { useEffect, useRef, useState } from "react";
import { renderProjectInBrowser } from "./renderBrowser.js";

export default function App() {
  const [url, setUrl] = useState("");
  const [tone, setTone] = useState("default");
  const [format, setFormat] = useState("landscape");
  const [tracks, setTracks] = useState([]);

  const [jobId, setJobId] = useState(() => localStorage.getItem("brag_last_job_id"));
  const [showWorkspace, setShowWorkspace] = useState(() => Boolean(localStorage.getItem("brag_last_job_id")));
  const [status, setStatus] = useState("queued");
  const [stepText, setStepText] = useState("Starting...");
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [videoUrl, setVideoUrl] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [isWebm, setIsWebm] = useState(false);
  const [shareCopy, setShareCopy] = useState("");
  const [copied, setCopied] = useState(false);

  const [project, setProject] = useState(null);
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [selectedElId, setSelectedElId] = useState(null);
  const [saveBadge, setSaveBadge] = useState("draft");
  const [stageScale, setStageScale] = useState(1);

  const viewportRef = useRef(null);
  const editorRef = useRef(null);
  const videoRef = useRef(null);
  const pollRef = useRef(null);
  const saveRef = useRef(null);

  useEffect(() => {
    fetch("/api/tracks")
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setTracks(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (jobId) {
      startPolling(jobId);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  useEffect(() => {
    function updateScale() {
      if (!viewportRef.current || !project) return;
      const w = viewportRef.current.clientWidth || 720;
      setStageScale(w / project.width);
    }
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [project, activeSceneIdx]);

  function startPolling(id) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollJob(id);
    pollRef.current = setInterval(() => pollJob(id), 2000);
  }

  async function pollJob(id) {
    try {
      const res = await fetch(`/api/jobs/${id}`);
      if (!res.ok) {
        if (res.status === 404) {
          clearInterval(pollRef.current);
          localStorage.removeItem("brag_last_job_id");
          setJobId(null);
          setShowWorkspace(false);
        }
        return;
      }
      const job = await res.json();
      setStepText(job.step || job.status);
      setStatus(job.status);
      if (Array.isArray(job.logs)) setLogs(job.logs);

      if (job.project) {
        setProject((prev) => prev || structuredClone(job.project));
        setSelectedElId((prev) => prev || job.project.scenes[0]?.elements[0]?.id || null);
      }

      if (job.status === "done") {
        clearInterval(pollRef.current);
        setBusy(false);
        setSaveBadge("video synced");
        setIsWebm(false);
        setVideoUrl(job.videoUrl || "");
        setPosterUrl(job.posterUrl || "");
        setShareCopy(job.shareCopy || "");
        if (videoRef.current) videoRef.current.load();
      } else if (job.status === "error") {
        clearInterval(pollRef.current);
        setBusy(false);
        setError(job.error || "Unknown error");
      }
    } catch {
      // ignore transient poll errors
    }
  }

  function scheduleSave(nextProject) {
    if (!jobId || !nextProject) return;
    setSaveBadge("unsaved · click Save & Render");
    if (saveRef.current) clearTimeout(saveRef.current);
    saveRef.current = setTimeout(async () => {
      try {
        await fetch(`/api/jobs/${jobId}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project: nextProject }),
        });
        setSaveBadge("draft saved · click Save & Render");
      } catch {
        setSaveBadge("unsaved");
      }
    }, 400);
  }

  async function runBrowserRender(targetProject) {
    setStepText("Rendering 20s video in browser...");
    setStatus("rendering");
    setLogs(["Recording 20s animated canvas to WebM..."]);
    const blobUrl = await renderProjectInBrowser(targetProject);
    setStepText("Video ready!");
    setStatus("done");
    setSaveBadge("video synced");
    setIsWebm(true);
    setVideoUrl(blobUrl);
    setPosterUrl("");
    setLogs(["Rendered 20s WebM video in browser."]);
    setBusy(false);
    if (videoRef.current) videoRef.current.load();
  }

  async function handleGenerate(e) {
    e.preventDefault();
    if (pollRef.current) clearInterval(pollRef.current);
    setBusy(true);
    setShowWorkspace(true);
    setError("");
    setVideoUrl("");
    setProject(null);
    setLogs(["Submitting job..."]);
    setStepText("Starting...");
    setStatus("queued");

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), tone, format }),
      });

      if (res.status === 404) {
        // Vercel serverless mode
        setJobId(null);
        localStorage.removeItem("brag_last_job_id");
        setStepText("Analyzing website theme & copy...");
        setStatus("analyzing");
        const aRes = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: url.trim(), tone, format }),
        });
        const aData = await aRes.json();
        if (!aRes.ok) throw new Error(aData.error || "Failed to analyze website");
        setProject(aData.project);
        setActiveSceneIdx(0);
        setSelectedElId(aData.project.scenes[0]?.elements[0]?.id || null);
        setShareCopy(aData.shareCopy || "");
        await runBrowserRender(aData.project);
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start job");
      setJobId(data.id);
      localStorage.setItem("brag_last_job_id", data.id);
      startPolling(data.id);
    } catch (err) {
      setError(err.message || "Failed to generate video");
      setStatus("error");
      setBusy(false);
    }
  }

  async function handleRerender() {
    if (!project) return;
    setBusy(true);
    setError("");
    setSaveBadge("rendering video...");
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (!jobId) {
      await runBrowserRender(project);
      return;
    }

    try {
      const res = await fetch(`/api/jobs/${jobId}/rerender`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Re-render failed");
      }
      startPolling(jobId);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function updateProject(updater) {
    setProject((prev) => {
      const next = structuredClone(prev);
      updater(next);
      scheduleSave(next);
      return next;
    });
  }

  function handleDragStart(ev, el) {
    ev.preventDefault();
    setSelectedElId(el.id);
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origX = el.x;
    const origY = el.y;

    const onMove = (moveEv) => {
      const dx = (moveEv.clientX - startX) / stageScale;
      const dy = (moveEv.clientY - startY) / stageScale;
      setProject((prev) => {
        const next = structuredClone(prev);
        const target = next.scenes[activeSceneIdx].elements.find((item) => item.id === el.id);
        if (target) {
          target.x = Math.round(origX + dx);
          target.y = Math.round(origY + dy);
        }
        return next;
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setProject((prev) => {
        scheduleSave(prev);
        return prev;
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const activeScene = project?.scenes[activeSceneIdx];
  const selectedEl = activeScene?.elements.find((e) => e.id === selectedElId);

  return (
    <>
      <header className="hero">
        <div className="topbar">
          <span>Video Flexx</span>
          <span className="badge">analyze · edit every element · render</span>
        </div>
        <h1>
          paste your website.
          <br />
          edit &amp; render your video.
        </h1>
        <p className="sub">
          Enter any website URL to analyze its theme and copy, then drag, edit, and recolor every
          element in the video before downloading.
        </p>

        <form className="form-card" onSubmit={handleGenerate}>
          <div className="input-row">
            <input
              type="url"
              placeholder="https://your-website.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
            <select value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Tone">
              <option value="default">Tone: Default</option>
              <option value="polished">Tone: Polished</option>
              <option value="yc-parody">Tone: YC Parody</option>
              <option value="chaotic">Tone: Chaotic</option>
              <option value="deadpan">Tone: Deadpan</option>
              <option value="cinematic">Tone: Cinematic</option>
              <option value="app-store">Tone: App Store</option>
            </select>
            <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Format">
              <option value="landscape">16:9 Landscape</option>
              <option value="square">1:1 Square</option>
              <option value="vertical">9:16 Vertical</option>
            </select>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Working..." : "Generate Video"}
            </button>
          </div>
        </form>
      </header>

      {showWorkspace && (
        <main className="workspace">
          <section className="panel">
            <div className="status-line">
              <strong>{stepText}</strong>
              <span className="status-pill">{status}</span>
            </div>
            {error && <div className="error-msg">{error}</div>}
            <div className="log-box">{logs.length ? logs.join("\n") : "Waiting for logs..."}</div>
          </section>

          {videoUrl && (
            <section className="panel">
              <h3>Your Launch Video</h3>
              <video ref={videoRef} src={videoUrl} poster={posterUrl || undefined} controls playsInline />
              <div className="actions">
                <a className="primary" href={videoUrl} download={isWebm ? "brag.webm" : "brag.mp4"}>
                  {isWebm ? "Download brag.webm" : "Download brag.mp4"}
                </a>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                >
                  Edit Video
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareCopy);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? "Copied!" : "Copy Share Text"}
                </button>
              </div>
              {shareCopy && <pre className="share-copy">{shareCopy}</pre>}
            </section>
          )}

          {project && activeScene && (
            <section ref={editorRef} className="panel">
              <div className="editor-header">
                <div>
                  <h3>
                    Interactive Video Editor{" "}
                    <span className="status-pill" style={{ marginLeft: 8, verticalAlign: "middle" }}>
                      {saveBadge}
                    </span>
                  </h3>
                  <small style={{ color: "var(--dark-soft)" }}>
                    Drag any element or edit text, color, and size — then click{" "}
                    <strong>Save &amp; Render Video</strong> to apply to the video.
                  </small>
                </div>
                <div className="actions" style={{ marginTop: 0 }}>
                  <button
                    className="btn-secondary"
                    type="button"
                    onClick={() => {
                      const newEl = {
                        id: `custom-${Date.now().toString(36)}`,
                        label: "Custom Text",
                        text: "New text element",
                        x: 120,
                        y: 120,
                        fontSize: 48,
                        color: "#faf3ee",
                        fontWeight: 700,
                      };
                      updateProject((p) => {
                        p.scenes[activeSceneIdx].elements.push(newEl);
                      });
                      setSelectedElId(newEl.id);
                    }}
                  >
                    + Add Text
                  </button>
                  <button className="primary" type="button" disabled={busy} onClick={handleRerender}>
                    {busy ? "Rendering..." : "Save & Render Video"}
                  </button>
                </div>
              </div>

              <div className="scene-tabs">
                {project.scenes.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`scene-tab ${idx === activeSceneIdx ? "active" : ""}`}
                    onClick={() => {
                      setActiveSceneIdx(idx);
                      setSelectedElId(project.scenes[idx].elements[0]?.id || null);
                    }}
                  >
                    {s.name}
                  </button>
                ))}
              </div>

              <div className="editor-grid">
                <div className="canvas-shell">
                  <div
                    ref={viewportRef}
                    className="canvas-viewport"
                    style={{ height: Math.round(project.height * stageScale) }}
                  >
                    <div
                      className="canvas-stage"
                      style={{
                        width: project.width,
                        height: project.height,
                        transform: `scale(${stageScale})`,
                        background: activeScene.bgColor,
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: "radial-gradient(circle at 80% 15%, rgba(255,255,255,0.12), transparent 55%)",
                          pointerEvents: "none",
                        }}
                      />
                      {activeScene.elements
                        .filter((el) => el.box)
                        .map((el) => (
                          <div
                            key={`${el.id}-box`}
                            style={{
                              position: "absolute",
                              left: Math.round(el.boxX ?? el.x - 32),
                              top: Math.round(el.boxY ?? el.y - 32),
                              width: Math.round(el.boxWidth || 520),
                              height: Math.round(el.boxHeight || 360),
                              background: el.boxBg || "#1f1f24",
                              border: "2px solid rgba(255,255,255,0.09)",
                              borderRadius: 24,
                              boxShadow: "0 24px 64px rgba(0,0,0,0.35)",
                              pointerEvents: "none",
                            }}
                          />
                        ))}
                      {activeScene.elements.map((el) => (
                        <div
                          key={el.id}
                          className={`canvas-el ${el.id === selectedElId ? "selected" : ""}`}
                          onPointerDown={(ev) => handleDragStart(ev, el)}
                          style={{
                            left: Math.round(el.x),
                            top: Math.round(el.y),
                            fontSize: Math.round(el.fontSize),
                            color: el.color,
                            fontWeight: el.fontWeight || 600,
                            lineHeight: 1.18,
                            fontFamily: el.mono ? "Geist Mono, monospace" : "Geist, sans-serif",
                            maxWidth: el.maxWidth || undefined,
                            ...(el.pill
                              ? {
                                  background: el.bgColor || "#111",
                                  padding: "14px 28px",
                                  borderRadius: 999,
                                }
                              : {}),
                          }}
                        >
                          {el.text}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <aside className="inspector">
                  <div className="field">
                    <label>Scene Background</label>
                    <input
                      type="color"
                      value={activeScene.bgColor}
                      onChange={(e) =>
                        updateProject((p) => {
                          p.scenes[activeSceneIdx].bgColor = e.target.value;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Music Track</label>
                    <select
                      value={project.musicFile}
                      onChange={(e) =>
                        updateProject((p) => {
                          p.musicFile = e.target.value;
                        })
                      }
                    >
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <hr style={{ border: "none", borderTop: "1px solid var(--dark-rule)" }} />
                  {selectedEl ? (
                    <div className="el-inspector">
                      <div className="field">
                        <label>{selectedEl.label || "Element"} Text</label>
                        <textarea
                          rows={3}
                          value={selectedEl.text}
                          onChange={(e) =>
                            updateProject((p) => {
                              const item = p.scenes[activeSceneIdx].elements.find((x) => x.id === selectedEl.id);
                              if (item) item.text = e.target.value;
                            })
                          }
                        />
                      </div>
                      <div className="row-2">
                        <div className="field">
                          <label>Text Color</label>
                          <input
                            type="color"
                            value={selectedEl.color}
                            onChange={(e) =>
                              updateProject((p) => {
                                const item = p.scenes[activeSceneIdx].elements.find((x) => x.id === selectedEl.id);
                                if (item) item.color = e.target.value;
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Font Size (px)</label>
                          <input
                            type="number"
                            min={16}
                            max={220}
                            value={Math.round(selectedEl.fontSize)}
                            onChange={(e) =>
                              updateProject((p) => {
                                const item = p.scenes[activeSceneIdx].elements.find((x) => x.id === selectedEl.id);
                                if (item) item.fontSize = Number(e.target.value) || 24;
                              })
                            }
                          />
                        </div>
                      </div>
                      <div className="row-2">
                        <div className="field">
                          <label>X Position</label>
                          <input
                            type="number"
                            value={Math.round(selectedEl.x)}
                            onChange={(e) =>
                              updateProject((p) => {
                                const item = p.scenes[activeSceneIdx].elements.find((x) => x.id === selectedEl.id);
                                if (item) item.x = Number(e.target.value) || 0;
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label>Y Position</label>
                          <input
                            type="number"
                            value={Math.round(selectedEl.y)}
                            onChange={(e) =>
                              updateProject((p) => {
                                const item = p.scenes[activeSceneIdx].elements.find((x) => x.id === selectedEl.id);
                                if (item) item.y = Number(e.target.value) || 0;
                              })
                            }
                          />
                        </div>
                      </div>
                      <button
                        className="btn-danger"
                        type="button"
                        onClick={() => {
                          const remaining = activeScene.elements.filter((x) => x.id !== selectedEl.id);
                          updateProject((p) => {
                            p.scenes[activeSceneIdx].elements = remaining;
                          });
                          setSelectedElId(remaining[0]?.id || null);
                        }}
                      >
                        Delete Element
                      </button>
                    </div>
                  ) : (
                    <p style={{ fontSize: 13, color: "var(--dark-soft)" }}>
                      Click any element on the canvas to edit it.
                    </p>
                  )}
                </aside>
              </div>
            </section>
          )}
        </main>
      )}
    </>
  );
}
